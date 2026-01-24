"use client";

import { memo, useCallback, useState } from "react";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/components/ui/button";
import { useEditorStore } from "@/shared/stores/editorStore";
import {
  Sparkles,
  Trash2,
  Film,
  Scissors,
  Check,
  X,
  Loader2,
  ChevronRight,
} from "lucide-react";
import type { InlineAnnotation, AISuggestionData, EditorElement } from "@/shared/types";

interface Suggestion {
  id: string;
  type: "delete" | "broll" | "transition" | "pacing";
  title: string;
  description: string;
  elementIds: string[];
  status: "pending" | "accepted" | "rejected";
}

interface AISuggestionPanelProps {
  selectedElementIds: string[];
  selectedText: string;
  onClose: () => void;
  onBrollRequest: (query: string) => void;
}

export const AISuggestionPanel = memo(function AISuggestionPanel({
  selectedElementIds,
  selectedText,
  onClose,
  onBrollRequest,
}: AISuggestionPanelProps) {
  const {
    elements,
    markElementsDeleted,
    addAnnotation,
    pushEditAction,
  } = useEditorStore();

  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [hasAnalyzed, setHasAnalyzed] = useState(false);

  // Analyze selection and generate suggestions
  const analyzeSelection = useCallback(async () => {
    if (selectedElementIds.length === 0) return;

    setIsAnalyzing(true);
    
    // Get selected elements with context
    const selectedElements = selectedElementIds
      .map(id => elements.find(e => e.id === id))
      .filter(Boolean) as EditorElement[];

    const text = selectedText.toLowerCase();
    const words = text.split(/\s+/);
    const newSuggestions: Suggestion[] = [];

    // Detect filler words
    const fillerWords = ["um", "uh", "like", "you know", "basically", "actually", "so", "well"];
    const foundFillers: string[] = [];
    const fillerElementIds: string[] = [];
    
    selectedElements.forEach(el => {
      if (el.type === "word") {
        const wordLower = el.text.toLowerCase().replace(/[.,!?]/g, "");
        if (fillerWords.includes(wordLower)) {
          foundFillers.push(el.text);
          fillerElementIds.push(el.id);
        }
      }
    });

    if (fillerElementIds.length > 0) {
      newSuggestions.push({
        id: `sug_${Date.now()}_filler`,
        type: "delete",
        title: "Remove filler words",
        description: `Found ${fillerElementIds.length} filler word(s): "${foundFillers.slice(0, 3).join('", "')}"${foundFillers.length > 3 ? '...' : ''}`,
        elementIds: fillerElementIds,
        status: "pending",
      });
    }

    // Detect long silences
    const silenceElements = selectedElements.filter(
      el => el.type === "silence" && (el.end_ms - el.start_ms) > 500
    );
    
    if (silenceElements.length > 0) {
      newSuggestions.push({
        id: `sug_${Date.now()}_silence`,
        type: "delete",
        title: "Trim long pauses",
        description: `Found ${silenceElements.length} pause(s) longer than 0.5s that could be trimmed`,
        elementIds: silenceElements.map(e => e.id),
        status: "pending",
      });
    }

    // Suggest B-roll for visual content
    const visualKeywords = [
      "show", "look", "see", "watch", "view", "display",
      "beautiful", "amazing", "incredible", "stunning",
      "nature", "ocean", "mountain", "city", "sunset", "sunrise"
    ];
    
    const hasVisualContent = words.some(w => 
      visualKeywords.includes(w.replace(/[.,!?]/g, ""))
    );

    if (hasVisualContent && selectedElements.length >= 3) {
      const keywords = words.filter(w => 
        visualKeywords.includes(w.replace(/[.,!?]/g, ""))
      );
      newSuggestions.push({
        id: `sug_${Date.now()}_broll`,
        type: "broll",
        title: "Add B-roll footage",
        description: `Consider adding visual B-roll for "${keywords.slice(0, 2).join('", "')}"`,
        elementIds: selectedElementIds,
        status: "pending",
      });
    }

    // Suggest pacing improvement for very long selections
    if (selectedElements.length > 20) {
      const totalDuration = selectedElements.reduce(
        (sum, el) => sum + (el.end_ms - el.start_ms), 
        0
      );
      
      if (totalDuration > 15000) { // More than 15 seconds
        newSuggestions.push({
          id: `sug_${Date.now()}_pacing`,
          type: "pacing",
          title: "Consider tighter pacing",
          description: `This section is ${(totalDuration / 1000).toFixed(1)}s long. Consider trimming for better engagement.`,
          elementIds: selectedElementIds,
          status: "pending",
        });
      }
    }

    // If no suggestions found, provide general guidance
    if (newSuggestions.length === 0) {
      newSuggestions.push({
        id: `sug_${Date.now()}_none`,
        type: "pacing",
        title: "No issues detected",
        description: "This section looks good! No automatic suggestions available.",
        elementIds: [],
        status: "pending",
      });
    }

    // Simulate a brief analysis delay for better UX
    await new Promise(resolve => setTimeout(resolve, 800));

    setSuggestions(newSuggestions);
    setIsAnalyzing(false);
    setHasAnalyzed(true);
  }, [selectedElementIds, selectedText, elements]);

  // Accept a suggestion
  const handleAccept = useCallback((suggestion: Suggestion) => {
    switch (suggestion.type) {
      case "delete":
        // Delete the elements
        pushEditAction({
          id: `edit_${Date.now()}`,
          type: "delete",
          timestamp: Date.now(),
          elementIds: suggestion.elementIds,
        });
        markElementsDeleted(suggestion.elementIds);
        break;

      case "broll":
        // Trigger B-roll search with a relevant query
        const query = selectedText.split(" ").slice(0, 3).join(" ");
        onBrollRequest(query);
        break;

      case "transition":
        // Add a transition annotation
        if (suggestion.elementIds.length > 0) {
          const lastElementId = suggestion.elementIds[suggestion.elementIds.length - 1];
          const element = elements.find(e => e.id === lastElementId);
          if (element) {
            const annotation: InlineAnnotation = {
              id: `ann_${Date.now()}`,
              type: "transition",
              position: {
                afterElementId: lastElementId,
                clipId: element.clipId,
              },
              data: {
                type: "transition",
                transitionType: "fade",
                duration: 500,
              },
              createdAt: Date.now(),
            };
            addAnnotation(annotation);
          }
        }
        break;

      case "pacing":
        // For pacing, just mark the suggestion as helpful feedback
        break;
    }

    // Update suggestion status
    setSuggestions(prev =>
      prev.map(s =>
        s.id === suggestion.id ? { ...s, status: "accepted" } : s
      )
    );
  }, [selectedText, elements, markElementsDeleted, addAnnotation, pushEditAction, onBrollRequest]);

  // Reject a suggestion
  const handleReject = useCallback((suggestionId: string) => {
    setSuggestions(prev =>
      prev.map(s =>
        s.id === suggestionId ? { ...s, status: "rejected" } : s
      )
    );
  }, []);

  // Get icon for suggestion type
  const getSuggestionIcon = (type: Suggestion["type"]) => {
    switch (type) {
      case "delete":
        return Trash2;
      case "broll":
        return Film;
      case "transition":
        return ChevronRight;
      case "pacing":
        return Scissors;
      default:
        return Sparkles;
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-amber-400" />
          <span className="font-medium text-sm">AI Suggestions</span>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6"
          onClick={onClose}
        >
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>

      {/* Selection preview */}
      <div className="text-xs text-muted-foreground bg-muted/30 rounded px-2 py-1.5 line-clamp-2">
        Analyzing: &ldquo;{selectedText.slice(0, 100)}{selectedText.length > 100 ? '...' : ''}&rdquo;
      </div>

      {/* Analyze button */}
      {!hasAnalyzed && (
        <Button
          onClick={analyzeSelection}
          disabled={isAnalyzing}
          className="w-full"
          variant="secondary"
        >
          {isAnalyzing ? (
            <>
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              Analyzing...
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4 mr-2" />
              Analyze Selection
            </>
          )}
        </Button>
      )}

      {/* Suggestions list */}
      {hasAnalyzed && suggestions.length > 0 && (
        <div className="flex flex-col gap-2">
          {suggestions.map((suggestion) => {
            const Icon = getSuggestionIcon(suggestion.type);
            const isActioned = suggestion.status !== "pending";

            return (
              <div
                key={suggestion.id}
                className={cn(
                  "flex items-start gap-3 p-2 rounded-lg border transition-colors",
                  isActioned
                    ? suggestion.status === "accepted"
                      ? "bg-green-500/10 border-green-500/20"
                      : "bg-muted/30 border-border/50 opacity-50"
                    : "bg-card border-border hover:border-border/80"
                )}
              >
                <div
                  className={cn(
                    "p-1.5 rounded",
                    suggestion.type === "delete" && "bg-destructive/10 text-destructive",
                    suggestion.type === "broll" && "bg-blue-500/10 text-blue-400",
                    suggestion.type === "transition" && "bg-purple-500/10 text-purple-400",
                    suggestion.type === "pacing" && "bg-amber-500/10 text-amber-400"
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="font-medium text-sm">{suggestion.title}</div>
                  <div className="text-xs text-muted-foreground mt-0.5 line-clamp-2">
                    {suggestion.description}
                  </div>
                </div>

                {!isActioned && suggestion.elementIds.length > 0 && (
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-green-500 hover:text-green-500 hover:bg-green-500/10"
                      onClick={() => handleAccept(suggestion)}
                    >
                      <Check className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-muted-foreground hover:text-foreground"
                      onClick={() => handleReject(suggestion.id)}
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )}

                {isActioned && (
                  <div
                    className={cn(
                      "text-xs font-medium shrink-0",
                      suggestion.status === "accepted"
                        ? "text-green-500"
                        : "text-muted-foreground"
                    )}
                  >
                    {suggestion.status === "accepted" ? "Applied" : "Dismissed"}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Re-analyze button */}
      {hasAnalyzed && (
        <Button
          onClick={() => {
            setHasAnalyzed(false);
            setSuggestions([]);
          }}
          variant="ghost"
          size="sm"
          className="text-xs"
        >
          <Sparkles className="h-3 w-3 mr-1" />
          Analyze again
        </Button>
      )}
    </div>
  );
});
