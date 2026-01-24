"use client"

import * as React from "react"
import { GripVerticalIcon } from "lucide-react"
import { Group, Panel, Separator } from "react-resizable-panels"

import { cn } from "@/shared/lib/utils"

function ResizablePanelGroup({
  className,
  direction,
  ...props
}: Omit<React.ComponentProps<typeof Group>, 'orientation'> & {
  direction?: 'horizontal' | 'vertical'
}) {
  return (
    <Group
      data-slot="resizable-panel-group"
      orientation={direction}
      className={cn(
        "flex h-full w-full data-[panel-group-direction=vertical]:flex-col",
        className
      )}
      {...props}
    />
  )
}

// Helper to convert number to percentage string for v4 API
function toSizeString(value: number | string | undefined): string | undefined {
  if (value === undefined) return undefined
  if (typeof value === 'string') return value
  return `${value}%`
}

function ResizablePanel({
  defaultSize,
  minSize,
  maxSize,
  collapsedSize,
  onCollapse,
  onExpand,
  onResize,
  ...props
}: Omit<React.ComponentProps<typeof Panel>, 'defaultSize' | 'minSize' | 'maxSize' | 'collapsedSize' | 'onCollapse' | 'onExpand' | 'onResize'> & {
  defaultSize?: number | string
  minSize?: number | string
  maxSize?: number | string
  collapsedSize?: number | string
  onCollapse?: () => void
  onExpand?: () => void
  onResize?: (size: number, prevSize: number | undefined) => void
}) {
  const wasCollapsedRef = React.useRef<boolean | null>(null)
  const collapsedSizeNum = typeof collapsedSize === 'number' ? collapsedSize : 0

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const handleResize = React.useCallback((panelSize: any, _id: any, prevPanelSize: any) => {
    const size = typeof panelSize === 'number' ? panelSize : parseFloat(panelSize) || 0
    const prevSize = prevPanelSize !== undefined ? (typeof prevPanelSize === 'number' ? prevPanelSize : parseFloat(prevPanelSize) || 0) : undefined
    onResize?.(size, prevSize)

    const isCollapsed = size <= collapsedSizeNum
    const wasCollapsed = wasCollapsedRef.current

    if (wasCollapsed !== null) {
      if (!wasCollapsed && isCollapsed) {
        onCollapse?.()
      } else if (wasCollapsed && !isCollapsed) {
        onExpand?.()
      }
    }

    wasCollapsedRef.current = isCollapsed
  }, [onResize, onCollapse, onExpand, collapsedSizeNum])

  return (
    <Panel
      data-slot="resizable-panel"
      defaultSize={toSizeString(defaultSize)}
      minSize={toSizeString(minSize)}
      maxSize={toSizeString(maxSize)}
      collapsedSize={toSizeString(collapsedSize)}
      onResize={handleResize}
      {...props}
    />
  )
}

function ResizableHandle({
  withHandle,
  className,
  ...props
}: React.ComponentProps<typeof Separator> & {
  withHandle?: boolean
}) {
  return (
    <Separator
      data-slot="resizable-handle"
      className={cn(
        "bg-border focus-visible:ring-ring relative flex w-px items-center justify-center after:absolute after:inset-y-0 after:left-1/2 after:w-1 after:-translate-x-1/2 focus-visible:ring-1 focus-visible:ring-offset-1 focus-visible:outline-hidden data-[panel-group-direction=vertical]:h-px data-[panel-group-direction=vertical]:w-full data-[panel-group-direction=vertical]:after:left-0 data-[panel-group-direction=vertical]:after:h-1 data-[panel-group-direction=vertical]:after:w-full data-[panel-group-direction=vertical]:after:translate-x-0 data-[panel-group-direction=vertical]:after:-translate-y-1/2 [&[data-panel-group-direction=vertical]>div]:rotate-90",
        className
      )}
      {...props}
    >
      {withHandle && (
        <div className="bg-border z-10 flex h-4 w-3 items-center justify-center rounded-xs border">
          <GripVerticalIcon className="size-2.5" />
        </div>
      )}
    </Separator>
  )
}

export { ResizablePanelGroup, ResizablePanel, ResizableHandle }
