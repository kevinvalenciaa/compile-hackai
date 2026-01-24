"use client";

import {
  useCallback,
  useRef,
  useEffect,
  useState,
  useMemo,
  forwardRef,
  useImperativeHandle,
} from "react";
import { useEditorStore } from "@/shared/stores/editorStore";
import { TranscriptWord, WordSeparator, ClipBreak, type WordState } from "./TranscriptWord";
import { InlineAnnotationChip } from "./InlineAnnotationChip";
import { cn } from "@/shared/lib/utils";
import type { EditorElement, InlineAnnotation } from "@/shared/types";

// Selection state for multi-word selection
interface SelectionState {
  anchorElementId: string | null;
  focusElementId: string | null;
  isSelecting: boolean;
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
  onDelete?: (elementIds: string[]) => void;
  onAnnotationClick?: (annotation: InlineAnnotation) => void;
  onRequestBroll?: (elementIds: string[]) => void;
  onRequestAI?: (elementIds: string[], text: string) => void;
  className?: string;
}

export const TranscriptEditor = forwardRef<TranscriptEditorRef, TranscriptEditorProps>(
  function TranscriptEditor(
    {
      onSelectionChange,
      onDelete,
      onAnnotationClick,
      className,
    },
    ref
  ) {
    const {
      clips,
      elements,
      playheadPosition,
      markElementsDeleted,
      restoreElements,
      annotations,
      editHistory,
      historyIndex,
      pushEditAction,
      undo,
      redo,
    } = useEditorStore();

    const containerRef = useRef<HTMLDivElement>(null);
    const [selection, setSelection] = useState<SelectionState>({
      anchorElementId: null,
      focusElementId: null,
      isSelecting: false,
    });
    const [cursorElementId, setCursorElementId] = useState<string | null>(null);

    // Get all non-deleted elements with their clip context
    const elementsWithContext = useMemo(() => {
      const result: Array<{
        element: EditorElement;
        clipIndex: number;
        clipColor: string;
        isFirstInClip: boolean;
        annotation?: InlineAnnotation;
      }> = [];

      clips.forEach((clip, clipIndex) => {
        const clipElements = clip.elements;
        
        clipElements.forEach((element, elementIndex) => {
          // Find any annotation that should appear after this element
          const annotation = annotations?.find(
            (a) => a.position.afterElementId === element.id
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
    }, [clips, annotations]);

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
        if (el && !el.isDeleted) {
          ids.add(el.id);
        }
      }

      return ids;
    }, [selection.anchorElementId, selection.focusElementId, elementsWithContext]);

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

    // Find element at current playhead position
    const currentPlayingElementId = useMemo(() => {
      const element = elements.find(
        (el) =>
          !el.isDeleted &&
          playheadPosition >= el.start_ms &&
          playheadPosition < el.end_ms
      );
      return element?.id || null;
    }, [elements, playheadPosition]);

    // Determine word state
    const getWordState = useCallback(
      (elementId: string): WordState => {
        const element = elements.find((e) => e.id === elementId);
        if (!element) return "normal";
        if (element.isDeleted) return "deleted";
        if (elementId === currentPlayingElementId) return "playing";
        return "normal";
      },
      [elements, currentPlayingElementId]
    );

    // Handle mouse down - start selection
    const handleWordMouseDown = useCallback(
      (elementId: string, event: React.MouseEvent) => {
        event.preventDefault();
        
        if (event.shiftKey && selection.anchorElementId) {
          // Extend selection
          setSelection((prev) => ({
            ...prev,
            focusElementId: elementId,
          }));
        } else {
          // Start new selection
          setSelection({
            anchorElementId: elementId,
            focusElementId: elementId,
            isSelecting: true,
          });
          setCursorElementId(elementId);
        }
      },
      [selection.anchorElementId]
    );

    // Handle mouse enter while selecting
    const handleWordMouseEnter = useCallback(
      (elementId: string, event: React.MouseEvent) => {
        if (selection.isSelecting && event.buttons === 1) {
          setSelection((prev) => ({
            ...prev,
            focusElementId: elementId,
          }));
        }
      },
      [selection.isSelecting]
    );

    // Handle mouse up - end selection
    const handleMouseUp = useCallback(() => {
      setSelection((prev) => ({
        ...prev,
        isSelecting: false,
      }));
    }, []);

    // Handle word click
    const handleWordClick = useCallback(
      (elementId: string, event: React.MouseEvent) => {
        // Set playhead position to this element
        const element = elements.find((e) => e.id === elementId);
        if (element) {
          useEditorStore.getState().setPlayheadPosition(element.start_ms);
        }
      },
      [elements]
    );

    // Handle keyboard shortcuts
    const handleKeyDown = useCallback(
      (event: React.KeyboardEvent) => {
        const isMod = event.metaKey || event.ctrlKey;

        // Delete/Backspace - delete selected elements
        if (event.key === "Delete" || event.key === "Backspace") {
          event.preventDefault();
          
          let idsToDelete: string[];
          
          if (selectedElementIds.size > 0) {
            idsToDelete = Array.from(selectedElementIds);
          } else if (cursorElementId) {
            // Delete element at cursor
            idsToDelete = [cursorElementId];
          } else {
            return;
          }

          // Record action for undo
          pushEditAction({
            id: `edit_${Date.now()}`,
            type: "delete",
            timestamp: Date.now(),
            elementIds: idsToDelete,
          });

          markElementsDeleted(idsToDelete);
          onDelete?.(idsToDelete);
          
          // Clear selection after delete
          setSelection({
            anchorElementId: null,
            focusElementId: null,
            isSelecting: false,
          });
        }

        // Cmd+A - select all
        if (isMod && event.key === "a") {
          event.preventDefault();
          const nonDeletedElements = elementsWithContext.filter(
            (e) => !e.element.isDeleted
          );
          if (nonDeletedElements.length > 0) {
            setSelection({
              anchorElementId: nonDeletedElements[0].element.id,
              focusElementId: nonDeletedElements[nonDeletedElements.length - 1].element.id,
              isSelecting: false,
            });
          }
        }

        // Cmd+Z - undo
        if (isMod && event.key === "z" && !event.shiftKey) {
          event.preventDefault();
          undo();
        }

        // Cmd+Shift+Z or Cmd+Y - redo
        if ((isMod && event.key === "z" && event.shiftKey) || (isMod && event.key === "y")) {
          event.preventDefault();
          redo();
        }

        // Escape - clear selection
        if (event.key === "Escape") {
          setSelection({
            anchorElementId: null,
            focusElementId: null,
            isSelecting: false,
          });
        }

        // Arrow keys - move cursor
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          const currentIndex = cursorElementId
            ? elementsWithContext.findIndex((e) => e.element.id === cursorElementId)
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
                anchorElementId: prev.anchorElementId || cursorElementId || newElement.id,
                focusElementId: newElement.id,
                isSelecting: false,
              }));
            } else {
              // Move cursor without selection
              setSelection({
                anchorElementId: null,
                focusElementId: null,
                isSelecting: false,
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
      ]
    );

    // Handle container click (clear selection if clicking empty space)
    const handleContainerClick = useCallback((event: React.MouseEvent) => {
      if (event.target === containerRef.current) {
        setSelection({
          anchorElementId: null,
          focusElementId: null,
          isSelecting: false,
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
        });
      },
      getSelectedElementIds: () => Array.from(selectedElementIds),
      getSelectedTimeRange,
    }));

    // Auto-scroll to current playing word
    useEffect(() => {
      if (currentPlayingElementId && useEditorStore.getState().isPlaying) {
        const wordElement = containerRef.current?.querySelector(
          `[data-element-id="${currentPlayingElementId}"]`
        );
        wordElement?.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, [currentPlayingElementId]);

    // Render content
    let currentClipIndex = -1;

    return (
      <div
        ref={containerRef}
        className={cn(
          "h-full overflow-y-auto p-4 focus:outline-none",
          "select-none cursor-text",
          "bg-[#181818] text-foreground",
          className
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
        <div className="max-w-3xl mx-auto leading-relaxed text-base">
          {elementsWithContext.map(
            ({ element, clipIndex, clipColor, isFirstInClip, annotation }, index) => {
              const showClipBreak = clipIndex !== currentClipIndex;
              currentClipIndex = clipIndex;

              const wordState = getWordState(element.id);
              const isInSelection = selectedElementIds.has(element.id);
              const showSeparator = index > 0 && !isFirstInClip;

              // Check if previous element was also selected (for separator highlighting)
              const prevElement = index > 0 ? elementsWithContext[index - 1] : null;
              const prevInSelection = prevElement
                ? selectedElementIds.has(prevElement.element.id)
                : false;
              const separatorInSelection = isInSelection && prevInSelection;

              return (
                <span key={element.id}>
                  {showClipBreak && (
                    <ClipBreak clipIndex={clipIndex} color={clipColor} />
                  )}
                  
                  {showSeparator && (
                    <WordSeparator isInSelection={separatorInSelection} />
                  )}
                  
                  <TranscriptWord
                    element={element}
                    state={wordState}
                    isInSelection={isInSelection}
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
                </span>
              );
            }
          )}
          
          {elementsWithContext.length === 0 && (
            <div className="text-muted-foreground text-center py-8">
              No transcript content. Upload a video to get started.
            </div>
          )}
        </div>
      </div>
    );
  }
);
