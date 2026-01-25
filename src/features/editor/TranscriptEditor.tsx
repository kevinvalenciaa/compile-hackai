"use client";

import {
  useCallback,
  useRef,
  useEffect,
  useState,
  useMemo,
  useDeferredValue,
  forwardRef,
  useImperativeHandle,
  Fragment,
  startTransition,
} from "react";
import { useEditorStore } from "@/shared/stores/editorStore";
import { useShallow } from "zustand/shallow";
import {
  TranscriptWord,
  WordSeparator,
  type WordState,
} from "./TranscriptWord";
import { SceneBlock, DragGhost } from "./SceneBlock";
import { InlineAnnotationChip } from "./InlineAnnotationChip";
import { cn } from "@/shared/lib/utils";
import { Image as ImageIcon } from "lucide-react";
import type { EditorElement, InlineAnnotation, Segment } from "@/shared/types";

// Selection state for multi-word selection
interface SelectionState {
  anchorElementId: string | null;
  focusElementId: string | null;
  isSelecting: boolean;
  hasDragged: boolean; // Track if user actually dragged to select
}

// Public ref methods
export interface TranscriptEditorRef {
  focus: () => void;
  clearSelection: () => void;
  getSelectedElementIds: () => string[];
  getSelectedTimeRange: () => { startMs: number; endMs: number } | null;
}

interface TranscriptEditorProps {
  onSelectionChange?: (elementIds: string[], text: string) => void;
  onDragSelectComplete?: (elementIds: string[]) => void;
  onDelete?: (elementIds: string[]) => void;
  onAnnotationClick?: (annotation: InlineAnnotation) => void;
  onRequestBroll?: (elementIds: string[]) => void;
  onRequestAI?: (elementIds: string[], text: string) => void;
  onBrollClick?: (segment: Segment, text: string) => void;
  onCaptionClick?: (segment: Segment, text: string) => void;
  className?: string;
}

export const TranscriptEditor = forwardRef<
  TranscriptEditorRef,
  TranscriptEditorProps
>(function TranscriptEditor(
  {
    onSelectionChange,
    onDragSelectComplete,
    onDelete,
    onAnnotationClick,
    onBrollClick,
    onCaptionClick,
    className,
  },
  ref,
) {
  // Split store subscriptions for better performance
  // Core data that changes less frequently
  const {
    project,
    clips,
    segments,
    elements,
    isInitialized,
    annotations,
  } = useEditorStore(
    useShallow((state) => ({
      project: state.project,
      clips: state.clips,
      segments: state.segments,
      elements: state.elements,
      isInitialized: state.isInitialized,
      annotations: state.annotations,
    }))
  );

  // Playhead state - separate subscription to prevent re-renders during selection
  const playheadPosition = useEditorStore((state) => state.playheadPosition);
  const isPlaying = useEditorStore((state) => state.isPlaying);

  // Drag state
  const { isDraggingClip, dragClipId, dropTargetIndex } = useEditorStore(
    useShallow((state) => ({
      isDraggingClip: state.isDraggingClip,
      dragClipId: state.dragClipId,
      dropTargetIndex: state.dropTargetIndex,
    }))
  );

  // Actions - these don't cause re-renders
  const markElementsDeleted = useEditorStore((state) => state.markElementsDeleted);
  const restoreElements = useEditorStore((state) => state.restoreElements);
  const pushEditAction = useEditorStore((state) => state.pushEditAction);
  const undo = useEditorStore((state) => state.undo);
  const redo = useEditorStore((state) => state.redo);
  const setDropTarget = useEditorStore((state) => state.setDropTarget);
  const setDragState = useEditorStore((state) => state.setDragState);
  const reorderClips = useEditorStore((state) => state.reorderClips);
  const removeClip = useEditorStore((state) => state.removeClip);

  const containerRef = useRef<HTMLDivElement>(null);
  const hasDraggedRef = useRef(false); // Track drag state immediately (refs don't have async issues)
  const selectionFinishedRef = useRef(false); // Track if selection just finished to prevent click clearing

  // Performance optimization: track drag focus without state updates
  // This prevents re-renders during rapid mouse movement
  const dragFocusRef = useRef<string | null>(null);
  const rafIdRef = useRef<number | null>(null);

  // Track when the editor is ready for interaction
  const [isReady, setIsReady] = useState(false);

  // Custom drag state for smooth pointer-based dragging
  const [dragState, setLocalDragState] = useState<{
    isDragging: boolean;
    dragIndex: number | null;
    mouseX: number;
    mouseY: number;
    startY: number;
    containerWidth: number;
  }>({
    isDragging: false,
    dragIndex: null,
    mouseX: 0,
    mouseY: 0,
    startY: 0,
    containerWidth: 400,
  });

  // Defer expensive elements array to avoid blocking initial render
  const deferredElements = useDeferredValue(elements);
  const deferredClips = useDeferredValue(clips);
  const deferredSegments = useDeferredValue(segments);
  const deferredAnnotations = useDeferredValue(annotations);

  // Set ready state after initial mount with a short delay for smoother UX
  useEffect(() => {
    if (isInitialized && deferredClips.length > 0) {
      // Use requestAnimationFrame to ensure paint completes before enabling interactions
      const rafId = requestAnimationFrame(() => {
        setIsReady(true);
      });
      return () => cancelAnimationFrame(rafId);
    }
  }, [isInitialized, deferredClips.length]);

  const [selection, setSelection] = useState<SelectionState>({
    anchorElementId: null,
    focusElementId: null,
    isSelecting: false,
    hasDragged: false,
  });
  const [cursorElementId, setCursorElementId] = useState<string | null>(null);

  // CRITICAL: Refs to track current values for stable callbacks
  // This fixes stale closure issues with memoized TranscriptWord components
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const cursorElementIdRef = useRef(cursorElementId);
  cursorElementIdRef.current = cursorElementId;

  // Additional refs for other callback data
  const selectedElementIdsRef = useRef(new Set<string>());
  const brollElementIdsRef = useRef(new Set<string>());
  const captionElementInfoRef = useRef({ ids: new Set<string>(), firstIds: new Set<string>(), lastIds: new Set<string>() });

  // Get all non-deleted elements with their clip context
  // Use deferred values to prevent blocking initial render
  const elementsWithContext = useMemo(() => {
    const result: Array<{
      element: EditorElement;
      clipIndex: number;
      clipColor: string;
      isFirstInClip: boolean;
      annotation?: InlineAnnotation;
    }> = [];

    deferredClips.forEach((clip, clipIndex) => {
      const clipElements = clip.elements;

      clipElements.forEach((element, elementIndex) => {
        // Find any annotation that should appear after this element
        const annotation = deferredAnnotations?.find(
          (a) => a.position.afterElementId === element.id,
        );

        result.push({
          element,
          clipIndex,
          clipColor: clip.color,
          isFirstInClip: elementIndex === 0,
          annotation,
        });
      });
    });

    return result;
  }, [deferredClips, deferredAnnotations]);

  // Calculate which elements are in the current selection range
  const selectedElementIds = useMemo(() => {
    if (!selection.anchorElementId || !selection.focusElementId) {
      return new Set<string>();
    }

    const ids = new Set<string>();
    const allElementIds = elementsWithContext.map((e) => e.element.id);

    const anchorIndex = allElementIds.indexOf(selection.anchorElementId);
    const focusIndex = allElementIds.indexOf(selection.focusElementId);

    if (anchorIndex === -1 || focusIndex === -1) {
      return ids;
    }

    const startIndex = Math.min(anchorIndex, focusIndex);
    const endIndex = Math.max(anchorIndex, focusIndex);

    for (let i = startIndex; i <= endIndex; i++) {
      const el = elementsWithContext[i]?.element;
      if (el) {
        ids.add(el.id);
      }
    }

    return ids;
  }, [
    selection.anchorElementId,
    selection.focusElementId,
    elementsWithContext,
  ]);

  // Get selected text
  const selectedText = useMemo(() => {
    if (selectedElementIds.size === 0) return "";

    return elementsWithContext
      .filter((e) => selectedElementIds.has(e.element.id))
      .map((e) => e.element.text)
      .join(" ");
  }, [selectedElementIds, elementsWithContext]);

  // Get time range for selection
  const getSelectedTimeRange = useCallback(() => {
    if (selectedElementIds.size === 0) return null;

    const selectedElements = elementsWithContext
      .filter((e) => selectedElementIds.has(e.element.id))
      .map((e) => e.element);

    if (selectedElements.length === 0) return null;

    const startMs = Math.min(...selectedElements.map((e) => e.start_ms));
    const endMs = Math.max(...selectedElements.map((e) => e.end_ms));

    return { startMs, endMs };
  }, [selectedElementIds, elementsWithContext]);

  // Notify parent of selection changes
  useEffect(() => {
    const ids = Array.from(selectedElementIds);
    onSelectionChange?.(ids, selectedText);
  }, [selectedElementIds, selectedText, onSelectionChange]);

  // Keep refs in sync for stable callbacks
  useEffect(() => {
    selectedElementIdsRef.current = selectedElementIds;
  }, [selectedElementIds]);

  // Find element at current playhead position - only compute when playing
  // This prevents expensive lookups when user is just selecting text
  const currentPlayingElementId = useMemo(() => {
    // Skip computation if not playing - major performance win during selection
    if (!isPlaying) return null;

    const element = deferredElements.find(
      (el) =>
        !el.isDeleted &&
        playheadPosition >= el.start_ms &&
        playheadPosition < el.end_ms,
    );
    return element?.id || null;
  }, [deferredElements, playheadPosition, isPlaying]);

  // Compute which elements have B-roll applied and track first/last in each segment
  const brollElementInfo = useMemo(() => {
    const brollSegments = deferredSegments.filter(
      (s) => s.type === "broll" && s.properties.brollUrl,
    );
    const ids = new Set<string>();
    const firstIds = new Set<string>();
    const lastIds = new Set<string>();

    if (brollSegments.length === 0) return { ids, firstIds, lastIds };

    for (const broll of brollSegments) {
      // Find all elements in this B-roll segment (in order)
      const brollElements = deferredElements
        .filter(
          (el) =>
            !el.isDeleted &&
            el.start_ms < broll.end_ms &&
            el.end_ms > broll.start_ms,
        )
        .sort((a, b) => a.start_ms - b.start_ms);

      for (const el of brollElements) {
        ids.add(el.id);
      }

      if (brollElements.length > 0) {
        firstIds.add(brollElements[0].id);
        lastIds.add(brollElements[brollElements.length - 1].id);
      }
    }

    return { ids, firstIds, lastIds };
  }, [deferredElements, deferredSegments]);

  const brollElementIds = brollElementInfo.ids;

  // Compute which elements have caption styles applied (from segments, like B-roll)
  const captionElementInfo = useMemo(() => {
    const captionSegments = deferredSegments.filter(
      (s) => s.type === "caption" && s.properties.captionStyle,
    );
    const ids = new Set<string>();
    const firstIds = new Set<string>();
    const lastIds = new Set<string>();

    if (captionSegments.length === 0) return { ids, firstIds, lastIds };

    for (const caption of captionSegments) {
      // Find all elements in this caption segment (in order) - like B-roll
      const captionElements = deferredElements
        .filter(
          (el) =>
            !el.isDeleted &&
            el.start_ms < caption.end_ms &&
            el.end_ms > caption.start_ms,
        )
        .sort((a, b) => a.start_ms - b.start_ms);

      for (const el of captionElements) {
        ids.add(el.id);
      }

      if (captionElements.length > 0) {
        firstIds.add(captionElements[0].id);
        lastIds.add(captionElements[captionElements.length - 1].id);
      }
    }

    return { ids, firstIds, lastIds };
  }, [deferredElements, deferredSegments]);

  // Keep refs in sync for stable callbacks (broll and caption info)
  useEffect(() => {
    brollElementIdsRef.current = brollElementInfo.ids;
    captionElementInfoRef.current = captionElementInfo;
  }, [brollElementInfo, captionElementInfo]);

  // Pre-compute word states as a Map for O(1) lookup instead of O(n) per word
  // This is a critical performance optimization - avoids O(n²) complexity
  const wordStateMap = useMemo(() => {
    const stateMap = new Map<string, WordState>();
    for (const el of deferredElements) {
      if (el.isDeleted) {
        stateMap.set(el.id, "deleted");
      } else if (isPlaying && el.id === currentPlayingElementId) {
        stateMap.set(el.id, "playing");
      } else {
        stateMap.set(el.id, "normal");
      }
    }
    return stateMap;
  }, [deferredElements, currentPlayingElementId, isPlaying]);

  // Handle mouse down - start selection (STABLE callback using refs)
  const handleWordMouseDown = useCallback(
    (elementId: string, event: React.MouseEvent) => {
      event.preventDefault();

      // Right-click (button === 2): preserve selection if clicking within already selected text
      // Use ref for current selectedElementIds
      if (event.button === 2 && selectedElementIdsRef.current.has(elementId)) {
        // Don't change selection - just update cursor for context
        setCursorElementId(elementId);
        return;
      }

      // Default: If Shift is held, extend selection
      // Use ref for current selection state
      if (event.shiftKey && selectionRef.current.anchorElementId) {
        setSelection((prev) => ({
          ...prev,
          focusElementId: elementId,
        }));
        return;
      }

      // Standard selection logic - handle click on word to select/cursor
      // Reset drag tracking
      hasDraggedRef.current = false;

      // If clicking a word that is part of a B-roll or Caption segment, we want to select the WHOLE segment by default
      // to allow the toolbar to show the context actions (Edit/Remove)

      // Check B-roll context - use ref for current brollElementIds
      const hasBroll = brollElementIdsRef.current.has(elementId);
      if (hasBroll) {
        const clickedElement = elements.find((e) => e.id === elementId);
        if (clickedElement) {
          const brollSegments = segments.filter(
            (s) => s.type === "broll" && s.properties.brollUrl,
          );
          const containingBroll = brollSegments.find(
            (s) =>
              clickedElement.start_ms < s.end_ms &&
              clickedElement.end_ms > s.start_ms,
          );

          if (containingBroll) {
            // Select the whole B-roll segment
            const brollElements = elementsWithContext
              .filter(
                ({ element }) =>
                  !element.isDeleted &&
                  element.start_ms < containingBroll.end_ms &&
                  element.end_ms > containingBroll.start_ms,
              )
              .map(({ element }) => element);

            if (brollElements.length > 0) {
              setSelection({
                anchorElementId: brollElements[0].id,
                focusElementId: brollElements[brollElements.length - 1].id,
                isSelecting: false,
                hasDragged: false,
              });
              setCursorElementId(elementId);
              return;
            }
          }
        }
      }

      // Check Caption context (if not B-roll, or prioritize B-roll?)
      // User might want to edit caption. Let's prioritize B-roll selection if both exist for now,
      // or check if we can select based on what was "clicked" more precisely?
      // Actually, if we just select the word, the toolbar might not know it's part of a segment.
      // Let's replicate the "Select Whole Segment" logic for Caption too if no B-roll.
      // Use ref for current captionElementInfo
      const hasCaption = captionElementInfoRef.current.ids.has(elementId);
      if (hasCaption && !hasBroll) {
        const clickedElement = elements.find((e) => e.id === elementId);
        if (clickedElement) {
          const captionSegments = segments.filter(
            (s) => s.type === "caption" && s.properties.captionStyle,
          );
          const containingCaption = captionSegments.find(
            (s) =>
              clickedElement.start_ms < s.end_ms &&
              clickedElement.end_ms > s.start_ms,
          );

          if (containingCaption) {
            const captionElements = elementsWithContext
              .filter(
                ({ element }) =>
                  !element.isDeleted &&
                  element.start_ms < containingCaption.end_ms &&
                  element.end_ms > containingCaption.start_ms,
              )
              .map(({ element }) => element);

            if (captionElements.length > 0) {
              setSelection({
                anchorElementId: captionElements[0].id,
                focusElementId: captionElements[captionElements.length - 1].id,
                isSelecting: false,
                hasDragged: false,
              });
              setCursorElementId(elementId);
              return;
            }
          }
        }
      }

      // Default single word click - select the single word immediately
      // This allows the contextual toolbar to appear for single-word actions
      setSelection({
        anchorElementId: elementId,
        focusElementId: elementId,
        isSelecting: true,
        hasDragged: false,
      });
      setCursorElementId(elementId);
    },
    // Deps: only include stable values - selection state accessed via refs
    [elements, segments, elementsWithContext],
  );

  // Track pending focus element for batched updates during drag
  const pendingFocusRef = useRef<string | null>(null);
  const updateScheduledRef = useRef(false);

  // Handle mouse enter while selecting - STABLE callback using refs
  // This fixes the stale closure problem with memoized TranscriptWord components
  const handleWordMouseEnter = useCallback(
    (elementId: string, event: React.MouseEvent) => {
      // Use ref to get current selection state (avoids stale closure)
      if (selectionRef.current.isSelecting && event.buttons === 1) {
        hasDraggedRef.current = true; // Track drag immediately via ref

        // Skip if same element
        if (dragFocusRef.current === elementId) return;
        dragFocusRef.current = elementId;

        // Store the pending update but don't schedule if one is already pending
        pendingFocusRef.current = elementId;

        if (!updateScheduledRef.current) {
          updateScheduledRef.current = true;

          // Cancel any pending RAF
          if (rafIdRef.current) {
            cancelAnimationFrame(rafIdRef.current);
          }

          // Batch state update - only apply the latest focus position
          rafIdRef.current = requestAnimationFrame(() => {
            const focusId = pendingFocusRef.current;
            if (focusId) {
              setSelection((prev) => ({
                ...prev,
                // Use ref for cursorElementId too (avoids stale closure)
                anchorElementId: prev.anchorElementId || cursorElementIdRef.current,
                focusElementId: focusId,
                hasDragged: true,
              }));
            }
            updateScheduledRef.current = false;
            rafIdRef.current = null;
          });
        }
      }
    },
    [], // Empty deps - callback is stable, uses refs for current values
  );

  // Handle mouse up - end selection
  const handleMouseUp = useCallback(() => {
    // Check if this was a drag selection (user actually dragged to select multiple words)
    // Use ref for hasDragged to avoid stale state issues
    if (
      selection.isSelecting &&
      hasDraggedRef.current &&
      selection.anchorElementId &&
      selection.focusElementId
    ) {
      // Mark that we just finished a drag selection to prevent onClick from clearing it
      // (if mouse up happens on container background)
      selectionFinishedRef.current = true;

      // Calculate selected elements
      const anchorIndex = elementsWithContext.findIndex(
        (e) => e.element.id === selection.anchorElementId,
      );
      const focusIndex = elementsWithContext.findIndex(
        (e) => e.element.id === selection.focusElementId,
      );

      if (anchorIndex !== -1 && focusIndex !== -1) {
        const startIdx = Math.min(anchorIndex, focusIndex);
        const endIdx = Math.max(anchorIndex, focusIndex);
        const selectedCount = endIdx - startIdx + 1;

        // Only trigger if multiple words were selected via drag
        if (selectedCount > 1) {
          const selectedIds = elementsWithContext
            .slice(startIdx, endIdx + 1)
            .map((e) => e.element.id);
          onDragSelectComplete?.(selectedIds);
        }
      }

      // Reset the flag after a short delay since click fires right after mouseup
      setTimeout(() => {
        selectionFinishedRef.current = false;
      }, 100);
    }

    // Cancel any pending RAF
    if (rafIdRef.current) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }

    hasDraggedRef.current = false; // Reset ref
    dragFocusRef.current = null; // Reset focus tracking
    setSelection((prev) => ({
      ...prev,
      isSelecting: false,
      hasDragged: false,
    }));
  }, [selection, elementsWithContext, onDragSelectComplete]);

  // Handle word click
  const handleWordClick = useCallback(
    (elementId: string, event: React.MouseEvent) => {
      // Set playhead position to this element
      const element = elements.find((e) => e.id === elementId);
      if (element) {
        useEditorStore.getState().setPlayheadPosition(element.start_ms);
      }
    },
    [elements],
  );

  // Handle keyboard shortcuts
  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      const isMod = event.metaKey || event.ctrlKey;

      // Delete/Backspace - delete or restore selected elements
      if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();

        let idsToProcess: string[];

        if (selectedElementIds.size > 0) {
          idsToProcess = Array.from(selectedElementIds);
        } else if (cursorElementId) {
          // Process element at cursor
          idsToProcess = [cursorElementId];
        } else {
          return;
        }

        // Check if ALL are already deleted
        const allDeleted = idsToProcess.every((id) => {
          const el = elements.find((e) => e.id === id);
          return el?.isDeleted;
        });

        if (allDeleted) {
          // Restore functionality
          restoreElements(idsToProcess);
        } else {
          // Standard delete functionality
          pushEditAction({
            id: `edit_${Date.now()}`,
            type: "delete",
            timestamp: Date.now(),
            elementIds: idsToProcess,
          });

          markElementsDeleted(idsToProcess);
          onDelete?.(idsToProcess);
        }

        // Clear selection after action
        setSelection({
          anchorElementId: null,
          focusElementId: null,
          isSelecting: false,
          hasDragged: false,
        });
      }

      // Cmd+A - select all
      if (isMod && event.key === "a") {
        event.preventDefault();
        const nonDeletedElements = elementsWithContext.filter(
          (e) => !e.element.isDeleted,
        );
        if (nonDeletedElements.length > 0) {
          setSelection({
            anchorElementId: nonDeletedElements[0].element.id,
            focusElementId:
              nonDeletedElements[nonDeletedElements.length - 1].element.id,
            isSelecting: false,
            hasDragged: false,
          });
        }
      }

      // Cmd+Z - undo
      if (isMod && event.key === "z" && !event.shiftKey) {
        event.preventDefault();
        undo();
      }

      // Cmd+Shift+Z or Cmd+Y - redo
      if (
        (isMod && event.key === "z" && event.shiftKey) ||
        (isMod && event.key === "y")
      ) {
        event.preventDefault();
        redo();
      }

      // Escape - clear selection
      if (event.key === "Escape") {
        setSelection({
          anchorElementId: null,
          focusElementId: null,
          isSelecting: false,
          hasDragged: false,
        });
      }

      // Arrow keys - move cursor
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        const currentIndex = cursorElementId
          ? elementsWithContext.findIndex(
              (e) => e.element.id === cursorElementId,
            )
          : -1;

        const direction = event.key === "ArrowLeft" ? -1 : 1;
        let newIndex = currentIndex + direction;

        // Skip deleted elements
        while (
          newIndex >= 0 &&
          newIndex < elementsWithContext.length &&
          elementsWithContext[newIndex].element.isDeleted
        ) {
          newIndex += direction;
        }

        if (newIndex >= 0 && newIndex < elementsWithContext.length) {
          const newElement = elementsWithContext[newIndex].element;
          setCursorElementId(newElement.id);

          if (event.shiftKey) {
            // Extend selection
            setSelection((prev) => ({
              anchorElementId:
                prev.anchorElementId || cursorElementId || newElement.id,
              focusElementId: newElement.id,
              isSelecting: false,
              hasDragged: false,
            }));
          } else {
            // Move cursor without selection
            setSelection({
              anchorElementId: null,
              focusElementId: null,
              isSelecting: false,
              hasDragged: false,
            });
          }
        }
      }
    },
    [
      selectedElementIds,
      cursorElementId,
      elementsWithContext,
      markElementsDeleted,
      pushEditAction,
      undo,
      redo,
      onDelete,
    ],
  );

  // Handle container click (clear selection if clicking empty space)
  const handleContainerClick = useCallback((event: React.MouseEvent) => {
    if (selectionFinishedRef.current) {
      selectionFinishedRef.current = false;
      return;
    }

    if (event.target === containerRef.current) {
      setSelection({
        anchorElementId: null,
        focusElementId: null,
        isSelecting: false,
        hasDragged: false,
      });
    }
  }, []);

  // Expose methods via ref
  useImperativeHandle(ref, () => ({
    focus: () => containerRef.current?.focus(),
    clearSelection: () => {
      setSelection({
        anchorElementId: null,
        focusElementId: null,
        isSelecting: false,
        hasDragged: false,
      });
    },
    getSelectedElementIds: () => Array.from(selectedElementIds),
    getSelectedTimeRange,
  }));

  // Auto-scroll to current playing word
  useEffect(() => {
    if (currentPlayingElementId && useEditorStore.getState().isPlaying) {
      const wordElement = containerRef.current?.querySelector(
        `[data-element-id="${currentPlayingElementId}"]`,
      );
      wordElement?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [currentPlayingElementId]);

  // Group elements by clip for scene-based rendering
  const clipGroups = useMemo(() => {
    const groups: Array<{
      clipId: string;
      clipIndex: number;
      clipName: string;
      clipColor: string;
      elements: typeof elementsWithContext;
    }> = [];

    let currentGroup: (typeof groups)[0] | null = null;

    elementsWithContext.forEach((item) => {
      if (!currentGroup || currentGroup.clipIndex !== item.clipIndex) {
        // Start a new group
        const clip = deferredClips[item.clipIndex];
        currentGroup = {
          clipId: clip?.clip.id || "",
          clipIndex: item.clipIndex,
          clipName: clip?.clip.file_name || `Clip ${item.clipIndex + 1}`,
          clipColor: item.clipColor,
          elements: [],
        };
        groups.push(currentGroup);
      }
      currentGroup.elements.push(item);
    });

    return groups;
  }, [elementsWithContext, deferredClips]);

  // Custom pointer-based drag handlers for smooth interaction
  const handleSceneDragStart = useCallback(
    (clipIndex: number, e: React.PointerEvent) => {
      // Capture pointer for smooth tracking even outside the element
      (e.target as HTMLElement).setPointerCapture?.(e.pointerId);

      const containerWidth = containerRef.current?.offsetWidth || 400;

      setLocalDragState({
        isDragging: true,
        dragIndex: clipIndex,
        mouseX: e.clientX,
        mouseY: e.clientY,
        startY: e.clientY,
        containerWidth: Math.min(containerWidth - 80, 500),
      });

      setDragState(true, clipGroups[clipIndex]?.clipId || null);

      // Prevent text selection during drag
      document.body.style.userSelect = "none";
      document.body.style.cursor = "grabbing";
    },
    [clipGroups, setDragState]
  );

  // Handle clip deletion
  const handleDeleteClip = useCallback(
    (clipId: string) => {
      // Find the clip data and index to store in edit history
      const clipIndex = deferredClips.findIndex(c => c.clip.id === clipId);
      if (clipIndex === -1) return;

      const clipData = deferredClips[clipIndex];

      // Get all element IDs from this clip for the edit action
      const elementIds = clipData.elements.map(el => el.id);

      // Push edit action for undo/redo support with full clip data
      pushEditAction({
        id: `edit_${Date.now()}`,
        type: "delete_clip",
        timestamp: Date.now(),
        clipId,
        elementIds,
        deletedClipData: {
          clip: clipData.clip,
          transcript: clipData.transcript,
          clipIndex,
        },
      });

      // Remove the clip from the store
      removeClip(clipId);
    },
    [deferredClips, pushEditAction, removeClip]
  );

  // Handle pointer move during drag
  useEffect(() => {
    if (!dragState.isDragging) return;

    const handlePointerMove = (e: PointerEvent) => {
      setLocalDragState((prev) => ({
        ...prev,
        mouseX: e.clientX,
        mouseY: e.clientY,
      }));

      // Calculate drop target based on mouse position
      if (containerRef.current) {
        const sceneBlocks = containerRef.current.querySelectorAll(".scene-block");
        let newDropTarget: number | null = null;

        sceneBlocks.forEach((block, index) => {
          const rect = block.getBoundingClientRect();
          const midY = rect.top + rect.height / 2;

          if (e.clientY < midY && newDropTarget === null) {
            newDropTarget = index;
          }
        });

        // If we're past all blocks, drop at the end
        if (newDropTarget === null) {
          newDropTarget = clipGroups.length;
        }

        setDropTarget(newDropTarget);
      }
    };

    const handlePointerUp = () => {
      const fromIndex = dragState.dragIndex;
      const toIndex = dropTargetIndex;

      // Perform reorder if valid
      if (
        fromIndex !== null &&
        toIndex !== null &&
        fromIndex !== toIndex &&
        fromIndex !== toIndex - 1
      ) {
        const adjustedTarget = fromIndex < toIndex ? toIndex - 1 : toIndex;
        reorderClips(fromIndex, adjustedTarget);
      }

      // Reset drag state
      setLocalDragState({
        isDragging: false,
        dragIndex: null,
        mouseX: 0,
        mouseY: 0,
        startY: 0,
        containerWidth: 400,
      });
      setDragState(false, null);
      setDropTarget(null);

      // Restore body styles
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
    };

    document.addEventListener("pointermove", handlePointerMove);
    document.addEventListener("pointerup", handlePointerUp);

    return () => {
      document.removeEventListener("pointermove", handlePointerMove);
      document.removeEventListener("pointerup", handlePointerUp);
    };
  }, [
    dragState.isDragging,
    dragState.dragIndex,
    dropTargetIndex,
    clipGroups.length,
    reorderClips,
    setDragState,
    setDropTarget,
  ]);


  // Show loading skeleton for instant feedback before content is ready
  if (!isInitialized || !isReady) {
    return (
      <div
        className={cn(
          "h-full overflow-y-auto p-4",
          "bg-[#181818] text-foreground",
          "transcript-editor-scroll",
          className,
        )}
      >
        <div className="max-w-3xl mx-auto leading-loose text-base animate-pulse">
          {/* Scene header skeleton */}
          <div className="flex items-center gap-2 mb-6">
            <div className="w-1 h-4 rounded-full bg-muted/40" />
            <div className="h-3 w-16 bg-muted/30 rounded" />
            <div className="flex-1 h-px bg-muted/20" />
          </div>
          {/* Paragraph skeleton lines */}
          {[...Array(8)].map((_, i) => (
            <div key={i} className="mb-4">
              <div
                className="h-5 bg-muted/20 rounded mb-2"
                style={{ width: `${75 + Math.random() * 20}%` }}
              />
              <div
                className="h-5 bg-muted/20 rounded mb-2"
                style={{ width: `${60 + Math.random() * 30}%` }}
              />
              {i % 2 === 0 && (
                <div
                  className="h-5 bg-muted/20 rounded"
                  style={{ width: `${40 + Math.random() * 30}%` }}
                />
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={cn(
        "h-full overflow-y-auto p-4 focus:outline-none",
        "select-none cursor-text",
        "bg-[#181818] text-foreground",
        "transcript-editor-scroll",
        className,
      )}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onMouseUp={handleMouseUp}
      onClick={handleContainerClick}
      role="textbox"
      aria-label="Transcript editor"
      aria-multiline="true"
      aria-readonly="false"
    >
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Thumbnail tag at the beginning */}
        {project?.thumbnail_url && (
          <div className="flex items-center gap-2 mb-2">
            <button
              type="button"
              onClick={() => useEditorStore.getState().openThumbnailModal()}
              className={cn(
                "inline-flex items-center gap-1.5 px-2.5 py-1",
                "text-xs font-medium rounded-full border",
                "bg-orange-500/20 text-orange-400 border-orange-500/30",
                "hover:bg-orange-500/30 transition-colors cursor-pointer",
              )}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>Thumbnail</span>
            </button>
          </div>
        )}

        {clipGroups.map((group) => {
          // Determine drop position for this block
          const isBeingDragged = dragClipId === group.clipId;
          const isDropTarget =
            isDraggingClip &&
            !isBeingDragged &&
            (dropTargetIndex === group.clipIndex ||
              dropTargetIndex === group.clipIndex + 1);
          const dropPosition: "before" | "after" | null =
            dropTargetIndex === group.clipIndex
              ? "before"
              : dropTargetIndex === group.clipIndex + 1
                ? "after"
                : null;

          return (
            <SceneBlock
              key={group.clipId}
              clipId={group.clipId}
              clipIndex={group.clipIndex}
              clipName={group.clipName}
              color={group.clipColor}
              isDragging={isBeingDragged}
              isDropTarget={isDropTarget}
              dropPosition={dropPosition}
              onDragStart={handleSceneDragStart}
              onDeleteClip={handleDeleteClip}
            >
              {group.elements.map(({ element, annotation }, elementIndex) => {
                const wordState = wordStateMap.get(element.id) || "normal";
                const isInSelection = selectedElementIds.has(element.id);
                const showSeparator = elementIndex > 0;

                // Check if previous element was also selected (for separator highlighting)
                const prevElement =
                  elementIndex > 0 ? group.elements[elementIndex - 1] : null;
                const prevInSelection = prevElement
                  ? selectedElementIds.has(prevElement.element.id)
                  : false;
                const separatorInSelection = isInSelection && prevInSelection;

                // Check if both current and previous elements have B-roll (for continuous highlight)
                const currentHasBroll = brollElementIds.has(element.id);
                const prevHasBroll = prevElement
                  ? brollElementIds.has(prevElement.element.id)
                  : false;
                const separatorHasBroll =
                  currentHasBroll &&
                  prevHasBroll &&
                  !element.isDeleted &&
                  !prevElement?.element.isDeleted;

                // Check if both current and previous elements have caption styles (for continuous highlight)
                const currentHasCaption = captionElementInfo.ids.has(element.id);
                const prevHasCaption = prevElement
                  ? captionElementInfo.ids.has(prevElement.element.id)
                  : false;
                const separatorHasCaptionStyle =
                  currentHasCaption &&
                  prevHasCaption &&
                  !element.isDeleted &&
                  !prevElement?.element.isDeleted;

                return (
                  <Fragment key={element.id}>
                    {showSeparator && (
                      <WordSeparator
                        isInSelection={separatorInSelection}
                        hasBroll={separatorHasBroll}
                        hasCaptionStyle={separatorHasCaptionStyle}
                      />
                    )}

                    <TranscriptWord
                      element={element}
                      state={wordState}
                      isInSelection={isInSelection}
                      isCursor={cursorElementId === element.id}
                      hasBroll={brollElementIds.has(element.id)}
                      isFirstInBroll={brollElementInfo.firstIds.has(element.id)}
                      isLastInBroll={brollElementInfo.lastIds.has(element.id)}
                      hasCaptionStyle={captionElementInfo.ids.has(element.id)}
                      isFirstInCaption={captionElementInfo.firstIds.has(element.id)}
                      isLastInCaption={captionElementInfo.lastIds.has(element.id)}
                      onClick={handleWordClick}
                      onMouseDown={handleWordMouseDown}
                      onMouseEnter={handleWordMouseEnter}
                    />

                    {annotation && (
                      <InlineAnnotationChip
                        annotation={annotation}
                        onClick={() => onAnnotationClick?.(annotation)}
                      />
                    )}
                  </Fragment>
                );
              })}
            </SceneBlock>
          );
        })}

        {/* End drop indicator */}
        {dragState.isDragging && clipGroups.length > 0 && (
          <div
            className={cn(
              "flex items-center gap-2 transition-all duration-100 py-4",
              dropTargetIndex === clipGroups.length
                ? "opacity-100"
                : "opacity-0"
            )}
          >
            <div className="w-2.5 h-2.5 rounded-full bg-primary shadow-[0_0_8px_rgba(var(--primary),0.5)]" />
            <div className="flex-1 h-0.5 bg-primary rounded-full shadow-[0_0_8px_rgba(var(--primary),0.3)]" />
          </div>
        )}

        {/* Drag ghost - follows cursor */}
        {dragState.isDragging && dragState.dragIndex !== null && (
          <DragGhost
            x={dragState.mouseX}
            y={dragState.mouseY}
            width={dragState.containerWidth}
          >
            <div className="flex gap-3">
              <div
                className="w-1 rounded-full shrink-0"
                style={{ backgroundColor: clipGroups[dragState.dragIndex]?.clipColor }}
              />
              <div className="flex-1 min-w-0">
                <div className="text-xs text-muted-foreground font-medium mb-1 truncate">
                  {clipGroups[dragState.dragIndex]?.clipName}
                </div>
                <div className="text-sm text-foreground/80 line-clamp-2">
                  {clipGroups[dragState.dragIndex]?.elements
                    .slice(0, 20)
                    .map((e) => e.element.text)
                    .join(" ")}
                  {(clipGroups[dragState.dragIndex]?.elements.length || 0) > 20 && "..."}
                </div>
              </div>
            </div>
          </DragGhost>
        )}

        {clipGroups.length === 0 && (
          <div className="text-muted-foreground text-center py-8">
            No transcript content. Upload a video to get started.
          </div>
        )}
      </div>
    </div>
  );
});
