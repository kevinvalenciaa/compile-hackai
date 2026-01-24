"use client"

import { useState, useCallback, useEffect } from "react"
import { cn } from "@/shared/lib/utils"
import { Button } from "@/shared/components/ui/button"
import { Input } from "@/shared/components/ui/input"
import { Label } from "@/shared/components/ui/label"
import { Slider } from "@/shared/components/ui/slider"
import { ScrollArea } from "@/shared/components/ui/scroll-area"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/components/ui/popover"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shared/components/ui/collapsible"
import {
  Check,
  ChevronDown,
  Palette,
  Save,
  Type,
  X,
} from "lucide-react"
import type { ExtendedCaptionStyle, CaptionAnimationType } from "@/shared/types/style"
import type { CaptionPreset } from "@/shared/types"
import {
  SYSTEM_CAPTION_PRESETS,
  DEFAULT_CAPTION_STYLE,
  FONT_OPTIONS,
  ANIMATION_OPTIONS,
  POSITION_OPTIONS,
  TEXT_TRANSFORM_OPTIONS,
} from "./captionPresets"

interface InsertPosition {
  startMs: number
  endMs: number
}

interface InlineCaptionEditorProps {
  selectedText: string
  insertPosition: InsertPosition
  onComplete: (success: boolean, message: string, style: ExtendedCaptionStyle, presetName?: string) => void
  onCancel: () => void
  customPresets?: CaptionPreset[]
  onSavePreset?: (name: string, style: ExtendedCaptionStyle) => void
  initialStyle?: ExtendedCaptionStyle
  initialPresetName?: string
}

// Simple color picker component
function ColorPicker({
  value,
  onChange,
  label,
}: {
  value: string | null
  onChange: (color: string | null) => void
  label?: string
}) {
  const [inputValue, setInputValue] = useState(value || "#ffffff")

  useEffect(() => {
    setInputValue(value || "#ffffff")
  }, [value])

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newValue = e.target.value
    setInputValue(newValue)
    if (/^#[0-9A-Fa-f]{6}$/.test(newValue) || /^rgba?\(/.test(newValue)) {
      onChange(newValue)
    }
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          className="w-full h-8 justify-start gap-2 px-2"
        >
          <div
            className="w-4 h-4 rounded border"
            style={{ backgroundColor: value || "#ffffff" }}
          />
          <span className="text-xs truncate flex-1 text-left">
            {label || value || "Select"}
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-56 p-3" align="start">
        <div className="space-y-3">
          <div className="flex gap-2">
            <input
              type="color"
              value={inputValue.startsWith("#") ? inputValue : "#ffffff"}
              onChange={(e) => {
                setInputValue(e.target.value)
                onChange(e.target.value)
              }}
              className="w-10 h-10 rounded border cursor-pointer"
            />
            <Input
              value={inputValue}
              onChange={handleInputChange}
              placeholder="#ffffff"
              className="flex-1 h-10 text-xs"
            />
          </div>
          {value && (
            <Button
              variant="ghost"
              size="sm"
              className="w-full text-xs"
              onClick={() => onChange(null)}
            >
              Clear
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}

// Preset card component for inline display
function PresetCard({
  preset,
  isSelected,
  onClick,
}: {
  preset: CaptionPreset
  isSelected: boolean
  onClick: () => void
}) {
  const { style } = preset

  return (
    <button
      className={cn(
        "relative flex flex-col items-center justify-center shrink-0",
        "w-[100px] h-[70px] rounded-lg border-2 p-2",
        "transition-all hover:border-primary/50 hover:bg-accent/50",
        isSelected
          ? "border-primary bg-primary/10"
          : "border-border bg-muted/30"
      )}
      onClick={onClick}
    >
      {/* Preview text */}
      <span
        className="text-center line-clamp-1 leading-tight"
        style={{
          fontFamily: style.fontFamily,
          fontSize: Math.min(style.fontSize * 0.4, 14),
          fontWeight: style.fontWeight as number,
          color: style.color,
          textTransform: style.textTransform,
          letterSpacing: style.letterSpacing,
          textShadow: style.shadow
            ? `${style.shadow.offsetX}px ${style.shadow.offsetY}px ${style.shadow.blur}px ${style.shadow.color}`
            : undefined,
          WebkitTextStroke: style.strokeColor
            ? `${Math.max(1, style.strokeWidth * 0.3)}px ${style.strokeColor}`
            : undefined,
        }}
      >
        Sample
      </span>

      {/* Preset name */}
      <span className="absolute bottom-1 left-0 right-0 text-[9px] text-muted-foreground text-center truncate px-1">
        {preset.name}
      </span>

      {/* Selected indicator */}
      {isSelected && (
        <div className="absolute top-1 right-1 w-3.5 h-3.5 rounded-full bg-primary flex items-center justify-center">
          <Check className="w-2 h-2 text-primary-foreground" />
        </div>
      )}
    </button>
  )
}

export function InlineCaptionEditor({
  selectedText,
  insertPosition,
  onComplete,
  onCancel,
  customPresets = [],
  onSavePreset,
  initialStyle,
  initialPresetName,
}: InlineCaptionEditorProps) {
  const [style, setStyle] = useState<ExtendedCaptionStyle>(
    initialStyle || DEFAULT_CAPTION_STYLE
  )
  const [selectedPreset, setSelectedPreset] = useState<string | undefined>(
    initialPresetName
  )
  const [showCustomize, setShowCustomize] = useState(false)
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [newPresetName, setNewPresetName] = useState("")
  const [showSavePreset, setShowSavePreset] = useState(false)

  // Update state when editing a different segment (props change)
  useEffect(() => {
    setStyle(initialStyle || DEFAULT_CAPTION_STYLE)
    setSelectedPreset(initialPresetName)
  }, [initialStyle, initialPresetName])

  const allPresets = [...SYSTEM_CAPTION_PRESETS, ...customPresets]

  // Format time for display
  const formatTime = (ms: number) => {
    const seconds = Math.floor(ms / 1000)
    const minutes = Math.floor(seconds / 60)
    const remainingSeconds = seconds % 60
    return `${minutes}:${remainingSeconds.toString().padStart(2, "0")}`
  }

  // Update a single style property
  const updateStyle = useCallback(
    <K extends keyof ExtendedCaptionStyle>(key: K, value: ExtendedCaptionStyle[K]) => {
      setStyle((prev) => ({ ...prev, [key]: value }))
      setSelectedPreset(undefined)
    },
    []
  )

  // Update shadow property
  const updateShadow = useCallback(
    (shadowKey: "offsetX" | "offsetY" | "blur" | "color", value: number | string) => {
      setStyle((prev) => ({
        ...prev,
        shadow: prev.shadow
          ? { ...prev.shadow, [shadowKey]: value }
          : { offsetX: 0, offsetY: 0, blur: 4, color: "rgba(0,0,0,0.6)", [shadowKey]: value },
      }))
      setSelectedPreset(undefined)
    },
    []
  )

  // Apply preset (one-click apply)
  const handlePresetSelect = useCallback((preset: CaptionPreset) => {
    setStyle(preset.style)
    setSelectedPreset(preset.id)
    // Immediately apply when preset is clicked
    onComplete(true, `Applied "${preset.name}" caption style`, preset.style, preset.id)
  }, [onComplete])

  // Apply custom style
  const handleApply = useCallback(() => {
    onComplete(true, "Applied custom caption style", style, selectedPreset)
  }, [style, selectedPreset, onComplete])

  // Save as preset
  const handleSavePreset = useCallback(() => {
    if (newPresetName.trim() && onSavePreset) {
      onSavePreset(newPresetName.trim(), style)
      setNewPresetName("")
      setShowSavePreset(false)
    }
  }, [newPresetName, style, onSavePreset])

  return (
    <div className="flex flex-col gap-3">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Type className="w-4 h-4 text-green-400" />
          <span className="font-medium text-sm">Style Captions</span>
          <span className="text-xs text-muted-foreground">
            {formatTime(insertPosition.startMs)} - {formatTime(insertPosition.endMs)}
          </span>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6"
          onClick={onCancel}
        >
          <X className="w-3.5 h-3.5" />
        </Button>
      </div>

      {/* Selected text preview */}
      {selectedText && (
        <div className="px-3 py-2 bg-muted/30 rounded-lg">
          <p className="text-xs text-muted-foreground mb-0.5">Selected text:</p>
          <p className="text-sm italic truncate">&ldquo;{selectedText}&rdquo;</p>
        </div>
      )}

      {/* Preset grid - horizontal scroll */}
      <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-thin scrollbar-thumb-muted scrollbar-track-transparent">
        {allPresets.map((preset) => (
          <PresetCard
            key={preset.id}
            preset={preset}
            isSelected={selectedPreset === preset.id}
            onClick={() => handlePresetSelect(preset)}
          />
        ))}
      </div>

      {/* Customize section */}
      <Collapsible open={showCustomize} onOpenChange={setShowCustomize}>
        <CollapsibleTrigger asChild>
          <Button
            variant="outline"
            className="w-full justify-between h-8"
          >
            <span className="text-xs">Customize Style</span>
            <ChevronDown
              className={cn(
                "w-4 h-4 transition-transform",
                showCustomize && "rotate-180"
              )}
            />
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <ScrollArea className="h-[250px] mt-3">
            <div className="space-y-4 pr-3">
              {/* Font Family */}
              <div className="space-y-1.5">
                <Label className="text-xs">Font</Label>
                <Select
                  value={style.fontFamily}
                  onValueChange={(v) => updateStyle("fontFamily", v)}
                >
                  <SelectTrigger className="h-8">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {FONT_OPTIONS.map((font) => (
                      <SelectItem
                        key={font.value}
                        value={font.value}
                        style={{ fontFamily: font.value }}
                      >
                        {font.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Font Size & Weight */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Size ({style.fontSize}px)</Label>
                  <Slider
                    value={[style.fontSize]}
                    min={12}
                    max={72}
                    step={1}
                    onValueChange={([v]) => updateStyle("fontSize", v)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Weight ({style.fontWeight})</Label>
                  <Slider
                    value={[style.fontWeight as number]}
                    min={100}
                    max={900}
                    step={100}
                    onValueChange={([v]) => updateStyle("fontWeight", v)}
                  />
                </div>
              </div>

              {/* Colors */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Text Color</Label>
                  <ColorPicker
                    value={style.color}
                    onChange={(c) => updateStyle("color", c || "#ffffff")}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Highlight</Label>
                  <ColorPicker
                    value={style.highlightColor}
                    onChange={(c) => updateStyle("highlightColor", c)}
                  />
                </div>
              </div>

              {/* Position & Animation */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Position</Label>
                  <Select
                    value={style.position}
                    onValueChange={(v) => updateStyle("position", v as "top" | "center" | "bottom")}
                  >
                    <SelectTrigger className="h-8">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {POSITION_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Animation</Label>
                  <Select
                    value={style.animation}
                    onValueChange={(v) => updateStyle("animation", v as CaptionAnimationType)}
                  >
                    <SelectTrigger className="h-8">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ANIMATION_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Advanced Options */}
              <Collapsible open={showAdvanced} onOpenChange={setShowAdvanced}>
                <CollapsibleTrigger asChild>
                  <Button
                    variant="ghost"
                    className="w-full justify-between h-7 px-2"
                  >
                    <span className="text-xs">Advanced</span>
                    <ChevronDown
                      className={cn(
                        "w-3.5 h-3.5 transition-transform",
                        showAdvanced && "rotate-180"
                      )}
                    />
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleContent className="space-y-3 pt-2">
                  {/* Stroke */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Stroke Color</Label>
                      <ColorPicker
                        value={style.strokeColor}
                        onChange={(c) => updateStyle("strokeColor", c)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Stroke ({style.strokeWidth}px)</Label>
                      <Slider
                        value={[style.strokeWidth]}
                        min={0}
                        max={10}
                        step={0.5}
                        onValueChange={([v]) => updateStyle("strokeWidth", v)}
                      />
                    </div>
                  </div>

                  {/* Shadow */}
                  <div className="space-y-2">
                    <Label className="text-xs">Shadow</Label>
                    <div className="grid grid-cols-3 gap-2">
                      <div className="space-y-1">
                        <span className="text-[10px] text-muted-foreground">X</span>
                        <Slider
                          value={[style.shadow?.offsetX ?? 0]}
                          min={-10}
                          max={10}
                          step={1}
                          onValueChange={([v]) => updateShadow("offsetX", v)}
                        />
                      </div>
                      <div className="space-y-1">
                        <span className="text-[10px] text-muted-foreground">Y</span>
                        <Slider
                          value={[style.shadow?.offsetY ?? 0]}
                          min={-10}
                          max={10}
                          step={1}
                          onValueChange={([v]) => updateShadow("offsetY", v)}
                        />
                      </div>
                      <div className="space-y-1">
                        <span className="text-[10px] text-muted-foreground">Blur</span>
                        <Slider
                          value={[style.shadow?.blur ?? 4]}
                          min={0}
                          max={20}
                          step={1}
                          onValueChange={([v]) => updateShadow("blur", v)}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Letter Spacing & Transform */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Spacing ({style.letterSpacing}px)</Label>
                      <Slider
                        value={[style.letterSpacing]}
                        min={-2}
                        max={10}
                        step={0.5}
                        onValueChange={([v]) => updateStyle("letterSpacing", v)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Transform</Label>
                      <Select
                        value={style.textTransform}
                        onValueChange={(v) =>
                          updateStyle("textTransform", v as "none" | "uppercase" | "lowercase")
                        }
                      >
                        <SelectTrigger className="h-8">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {TEXT_TRANSFORM_OPTIONS.map((opt) => (
                            <SelectItem key={opt.value} value={opt.value}>
                              {opt.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {/* Behind Subject Toggle */}
                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5">
                      <Label className="text-xs">Behind Subject</Label>
                      <p className="text-[10px] text-muted-foreground">
                        Render behind speaker
                      </p>
                    </div>
                    <button
                      className={cn(
                        "w-9 h-5 rounded-full transition-colors",
                        style.behindSubject ? "bg-primary" : "bg-muted"
                      )}
                      onClick={() => updateStyle("behindSubject", !style.behindSubject)}
                    >
                      <div
                        className={cn(
                          "w-4 h-4 rounded-full bg-white shadow transition-transform",
                          style.behindSubject ? "translate-x-4" : "translate-x-0.5"
                        )}
                      />
                    </button>
                  </div>
                </CollapsibleContent>
              </Collapsible>

              {/* Save as Preset */}
              {onSavePreset && (
                <div className="pt-2 border-t">
                  {showSavePreset ? (
                    <div className="flex gap-2">
                      <Input
                        placeholder="Preset name..."
                        value={newPresetName}
                        onChange={(e) => setNewPresetName(e.target.value)}
                        className="h-8 text-sm"
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleSavePreset()
                          if (e.key === "Escape") setShowSavePreset(false)
                        }}
                      />
                      <Button
                        size="sm"
                        className="h-8"
                        onClick={handleSavePreset}
                        disabled={!newPresetName.trim()}
                      >
                        <Save className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full h-8"
                      onClick={() => setShowSavePreset(true)}
                    >
                      <Palette className="w-3.5 h-3.5 mr-2" />
                      Save as Preset
                    </Button>
                  )}
                </div>
              )}
            </div>
          </ScrollArea>

          {/* Apply button for custom styles */}
          <div className="flex justify-end gap-2 pt-3 mt-3 border-t">
            <Button variant="outline" size="sm" onClick={onCancel}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleApply}>
              Apply Style
            </Button>
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  )
}
