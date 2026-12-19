import { useRef } from 'react'
import {
  ArrowUpRight,
  Brush,
  Circle,
  Eraser,
  Flame,
  Highlighter,
  LockKeyhole,
  Minus,
  Monitor,
  Pen,
  Pencil,
  Rainbow,
  Shapes,
  Sparkles,
  Square,
  Trash2,
  Type,
  Undo2,
  X,
  Zap,
} from 'lucide-react'
import {
  ANIMATED_TEXTURES,
  AUDIENCE_COLORS,
  AUDIENCE_FADE_PRESETS,
  audienceWidthToSlider,
  isBrushTool,
  isShapeTool,
  sliderToAudienceWidth,
  type AudiencePermissions,
  type AudienceTool,
  type BrushTool,
  type ShapeTool,
  type TextSize,
  type TextStyle,
} from './audienceTools'
import './audienceTools.css'

export type AudiencePaletteProps = {
  isHost: boolean
  permissions: AudiencePermissions
  tool: AudienceTool
  color: string
  width: number
  textStyle: TextStyle
  textSize: TextSize
  canUndo?: boolean
  onToolChange: (tool: AudienceTool) => void
  onColorChange: (color: string) => void
  onWidthChange: (width: number) => void
  onTextStyleChange: (style: TextStyle) => void
  onTextSizeChange: (size: TextSize) => void
  onUndo: () => void
  onClear: () => void
  onClose: () => void
  className?: string
}

export type HostAudiencePopoverProps = {
  permissions: AudiencePermissions
  onChange: (next: AudiencePermissions) => void
  onOpenPalette: () => void
  onClearAll: () => void
  paletteOpen?: boolean
  activeCount?: number
  showOverlayOption?: boolean
  onClose?: () => void
  className?: string
}

type BrushMeta = {
  id: BrushTool
  label: string
  icon: typeof Pen
  accentClass?: string
}

const BRUSH_ITEMS: readonly BrushMeta[] = [
  { id: 'pen', label: 'Pen', icon: Pen },
  { id: 'neon', label: 'Neon', icon: Zap, accentClass: 'is-neon' },
  { id: 'sparkle', label: 'Sparkle', icon: Sparkles, accentClass: 'is-sparkle' },
  { id: 'plasma', label: 'Plasma', icon: Flame, accentClass: 'is-plasma' },
  { id: 'rainbow', label: 'Rainbow', icon: Rainbow, accentClass: 'is-rainbow' },
  { id: 'highlighter', label: 'Highlighter', icon: Highlighter },
  { id: 'chalk', label: 'Chalk', icon: Pencil },
]

type ShapeMeta = {
  id: ShapeTool
  label: string
  icon: typeof ArrowUpRight
}

const SHAPE_ITEMS: readonly ShapeMeta[] = [
  { id: 'arrow', label: 'Arrow', icon: ArrowUpRight },
  { id: 'rect', label: 'Rect', icon: Square },
  { id: 'ellipse', label: 'Ellipse', icon: Circle },
  { id: 'line', label: 'Line', icon: Minus },
]

const COLOR_NAMES: Record<string, string> = {
  '#b5f369': 'Lucid Lime',
  '#ff4d6d': 'Crimson',
  '#38d9ff': 'Cyan',
  '#ffbe3b': 'Amber',
  '#c084fc': 'Violet',
  '#ff7b3b': 'Orange',
  '#34f5a8': 'Mint',
  '#ffffff': 'White',
}

function stopOverlayEvents(e: React.SyntheticEvent) {
  e.stopPropagation()
}

export function AudiencePalette({
  isHost,
  permissions,
  tool,
  color,
  width,
  textStyle,
  textSize,
  canUndo = true,
  onToolChange,
  onColorChange,
  onWidthChange,
  onTextStyleChange,
  onTextSizeChange,
  onUndo,
  onClear,
  onClose,
  className,
}: AudiencePaletteProps) {
  const lastBrushRef = useRef<BrushTool>(isBrushTool(tool) ? tool : 'pen')
  const lastShapeRef = useRef<ShapeTool>(isShapeTool(tool) ? tool : 'arrow')
  const thicknessSlider = audienceWidthToSlider(width)

  if (isBrushTool(tool)) lastBrushRef.current = tool
  if (isShapeTool(tool)) lastShapeRef.current = tool

  // Viewer notice pill when the host has disabled Audience Tools live mid-stream.
  if (!isHost && !permissions.enabled) {
    return (
      <div
        className={className ? `aud-notice ${className}` : 'aud-notice'}
        role="status"
        onPointerDown={stopOverlayEvents}
        onClick={stopOverlayEvents}
        onDoubleClick={stopOverlayEvents}
      >
        <LockKeyhole className="aud-notice-icon" aria-hidden="true" />
        <span>Audience Tools are turned off by the host</span>
        <button
          type="button"
          className="aud-icon-btn aud-close-btn"
          onClick={onClose}
          title="Close Audience Tools"
          aria-label="Close Audience Tools"
        >
          <X aria-hidden="true" />
        </button>
      </div>
    )
  }

  const drawAllowed = isHost || permissions.allowDraw
  const shapesAllowed = isHost || permissions.allowShapes
  const textAllowed = isHost || permissions.allowText
  const texturesAllowed = isHost || permissions.allowTextures

  const isBrushActive = isBrushTool(tool)
  const isShapeActive = isShapeTool(tool)
  const isTextActive = tool === 'text'
  const isEraserActive = tool === 'eraser'

  const activeBrushMeta =
    BRUSH_ITEMS.find((b) => b.id === (isBrushActive ? tool : lastBrushRef.current)) ?? BRUSH_ITEMS[0]
  const activeShapeMeta =
    SHAPE_ITEMS.find((s) => s.id === (isShapeActive ? tool : lastShapeRef.current)) ?? SHAPE_ITEMS[0]
  const ActiveBrushIcon = activeBrushMeta.icon
  const ActiveShapeIcon = activeShapeMeta.icon

  const selectBrushCategory = () => {
    if (!drawAllowed) return
    const preferred = lastBrushRef.current
    if (!texturesAllowed && ANIMATED_TEXTURES.has(preferred)) {
      onToolChange('pen')
    } else {
      onToolChange(preferred)
    }
  }

  const selectShapeCategory = () => {
    if (!shapesAllowed) return
    onToolChange(lastShapeRef.current)
  }

  return (
    <div
      className={className ? `aud-palette-shell ${className}` : 'aud-palette-shell'}
      onPointerDown={stopOverlayEvents}
      onClick={stopOverlayEvents}
      onDoubleClick={stopOverlayEvents}
    >
      {/* Contextual top sub-strip: Brushes / Shapes / Text options */}
      {isBrushActive && drawAllowed && (
        <div className="aud-substrip" role="group" aria-label="Brush styles">
          {BRUSH_ITEMS.map((item) => {
            const Icon = item.icon
            const isTexture = ANIMATED_TEXTURES.has(item.id)
            const blocked = isTexture && !texturesAllowed
            const selected = tool === item.id && !blocked
            return (
              <button
                key={item.id}
                type="button"
                className={`aud-subpill ${item.accentClass ?? ''}${selected ? ' is-active' : ''}${blocked ? ' is-locked' : ''}`}
                disabled={blocked}
                aria-pressed={selected}
                title={
                  blocked
                    ? `${item.label} — Animated textures are disabled by the host`
                    : `${item.label} brush`
                }
                onClick={() => onToolChange(item.id)}
              >
                <Icon aria-hidden="true" />
                <span>{item.label}</span>
                {blocked && <LockKeyhole className="aud-lock-mini" aria-hidden="true" />}
              </button>
            )
          })}
        </div>
      )}

      {isShapeActive && shapesAllowed && (
        <div className="aud-substrip" role="group" aria-label="Shapes">
          {SHAPE_ITEMS.map((item) => {
            const Icon = item.icon
            const selected = tool === item.id
            return (
              <button
                key={item.id}
                type="button"
                className={`aud-subpill${selected ? ' is-active' : ''}`}
                aria-pressed={selected}
                title={item.label}
                onClick={() => onToolChange(item.id)}
              >
                <Icon aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            )
          })}
        </div>
      )}

      {isTextActive && textAllowed && (
        <div className="aud-substrip" role="group" aria-label="Text callout style">
          <div className="aud-seg-group" aria-label="Text appearance">
            <button
              type="button"
              className={`aud-subpill${textStyle === 'pill' ? ' is-active' : ''}`}
              aria-pressed={textStyle === 'pill'}
              onClick={() => onTextStyleChange('pill')}
              title="Glass pill text callout"
            >
              <span>Pill</span>
            </button>
            <button
              type="button"
              className={`aud-subpill is-neon${textStyle === 'neon' ? ' is-active' : ''}`}
              aria-pressed={textStyle === 'neon'}
              onClick={() => onTextStyleChange('neon')}
              title="Glowing neon text callout"
            >
              <span>Neon</span>
            </button>
          </div>
          <span className="aud-mini-sep" aria-hidden="true" />
          <div className="aud-seg-group" aria-label="Text size">
            {(
              [
                ['sm', 'S', 'Small text'],
                ['md', 'M', 'Medium text'],
                ['lg', 'L', 'Large text'],
              ] as const
            ).map(([sz, label, tip]) => (
              <button
                key={sz}
                type="button"
                className={`aud-subpill aud-size-pill${textSize === sz ? ' is-active' : ''}`}
                aria-pressed={textSize === sz}
                title={tip}
                onClick={() => onTextSizeChange(sz)}
              >
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Primary floating studio dock */}
      <div className="aud-palette" role="toolbar" aria-label="Audience Tools">
        <div className="aud-group" role="group" aria-label="Tools">
          <button
            type="button"
            className={`aud-tool-btn${isBrushActive ? ' is-active' : ''}`}
            disabled={!drawAllowed}
            aria-pressed={isBrushActive}
            title={
              drawAllowed ? `Brushes (${activeBrushMeta.label})` : 'Freehand drawing is disabled by the host'
            }
            onClick={selectBrushCategory}
          >
            <ActiveBrushIcon aria-hidden="true" />
            <span className="aud-tool-label">Brush</span>
          </button>

          <button
            type="button"
            className={`aud-tool-btn${isShapeActive ? ' is-active' : ''}`}
            disabled={!shapesAllowed}
            aria-pressed={isShapeActive}
            title={shapesAllowed ? `Shapes (${activeShapeMeta.label})` : 'Shapes are disabled by the host'}
            onClick={selectShapeCategory}
          >
            {isShapeActive ? <ActiveShapeIcon aria-hidden="true" /> : <Shapes aria-hidden="true" />}
            <span className="aud-tool-label">Shapes</span>
          </button>

          <button
            type="button"
            className={`aud-tool-btn${isTextActive ? ' is-active' : ''}`}
            disabled={!textAllowed}
            aria-pressed={isTextActive}
            title={textAllowed ? 'Text callout' : 'Text callouts are disabled by the host'}
            onClick={() => onToolChange('text')}
          >
            <Type aria-hidden="true" />
            <span className="aud-tool-label">Text</span>
          </button>

          <button
            type="button"
            className={`aud-tool-btn${isEraserActive ? ' is-active' : ''}`}
            aria-pressed={isEraserActive}
            title={isHost ? 'Eraser (click or drag over any drawing)' : 'Eraser (erase your own drawings)'}
            onClick={() => onToolChange('eraser')}
          >
            <Eraser aria-hidden="true" />
            <span className="aud-tool-label">Eraser</span>
          </button>
        </div>

        <span className="aud-sep" aria-hidden="true" />

        {/* Color swatches */}
        <div className="aud-swatches" role="group" aria-label="Color">
          {AUDIENCE_COLORS.map((swatch) => {
            const selected = color.toLowerCase() === swatch.toLowerCase()
            const name = COLOR_NAMES[swatch] ?? swatch
            return (
              <button
                key={swatch}
                type="button"
                className={`aud-swatch${selected ? ' is-active' : ''}`}
                aria-label={name}
                aria-pressed={selected}
                title={name}
                style={{ '--aud-swatch': swatch } as React.CSSProperties}
                onClick={() => onColorChange(swatch)}
              >
                <span className="aud-swatch-dot" />
              </button>
            )
          })}
        </div>

        <span className="aud-sep" aria-hidden="true" />

        {/* Stroke thickness slider (0..100, no numeric label) */}
        <div className="aud-width-slider-wrap" role="group" aria-label="Stroke thickness">
          <span className="aud-width-end aud-width-end-sm" aria-hidden="true" />
          <input
            type="range"
            className="aud-width-slider"
            min={0}
            max={100}
            step={1}
            value={thicknessSlider}
            aria-label="Stroke thickness"
            title="Stroke thickness"
            style={{ '--aud-slider-pct': `${thicknessSlider}%` } as React.CSSProperties}
            onChange={(e) => onWidthChange(sliderToAudienceWidth(Number(e.currentTarget.value)))}
          />
          <span className="aud-width-end aud-width-end-lg" aria-hidden="true" />
        </div>

        <span className="aud-sep" aria-hidden="true" />

        {/* Undo, Clear, Close */}
        <div className="aud-actions" role="group" aria-label="Actions">
          <button
            type="button"
            className="aud-icon-btn"
            disabled={!canUndo}
            onClick={onUndo}
            title="Undo your last annotation"
            aria-label="Undo"
          >
            <Undo2 aria-hidden="true" />
          </button>

          <button
            type="button"
            className="aud-action-btn aud-clear-btn"
            onClick={onClear}
            title={isHost ? 'Clear all drawings on stream' : 'Clear your drawings'}
          >
            <Trash2 aria-hidden="true" />
            <span>{isHost ? 'Clear all' : 'Clear mine'}</span>
          </button>

          <button
            type="button"
            className="aud-icon-btn aud-close-btn"
            onClick={onClose}
            title="Exit drawing mode"
            aria-label="Exit drawing mode"
          >
            <X aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  )
}

type SwitchRowProps = {
  label: string
  hint?: string
  checked: boolean
  disabled?: boolean
  icon?: React.ReactNode
  emphasis?: boolean
  onToggle: () => void
}

function SwitchRow({ label, hint, checked, disabled, icon, emphasis, onToggle }: SwitchRowProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      className={`aud-pop-row${emphasis ? ' is-master' : ''}${checked ? ' is-on' : ''}`}
      onClick={onToggle}
    >
      <div className="aud-pop-copy">
        <span className="aud-pop-label">
          {icon}
          <span>{label}</span>
        </span>
        {hint && <span className="aud-pop-hint">{hint}</span>}
      </div>
      <span className={`aud-switch${checked ? ' is-on' : ''}`} aria-hidden="true">
        <span className="aud-switch-thumb" />
      </span>
    </button>
  )
}

export function HostAudiencePopover({
  permissions,
  onChange,
  onOpenPalette,
  onClearAll,
  paletteOpen = false,
  activeCount,
  showOverlayOption = false,
  onClose,
  className,
}: HostAudiencePopoverProps) {
  const toggle = (
    key: keyof Pick<
      AudiencePermissions,
      'enabled' | 'allowDraw' | 'allowShapes' | 'allowText' | 'allowTextures' | 'hostScreenOverlay'
    >,
  ) => {
    onChange({
      ...permissions,
      [key]: !permissions[key],
    })
  }

  return (
    <div
      className={className ? `aud-popover ${className}` : 'aud-popover'}
      role="dialog"
      aria-label="Audience Tools host controls"
      onPointerDown={stopOverlayEvents}
      onClick={stopOverlayEvents}
      onDoubleClick={stopOverlayEvents}
    >
      <div className="aud-pop-head">
        <div className="aud-pop-title">
          <Sparkles className="aud-pop-title-icon" aria-hidden="true" />
          <strong>Audience Tools</strong>
          <span className={`aud-pop-badge${permissions.enabled ? ' is-on' : ''}`}>
            {permissions.enabled ? 'ON' : 'OFF'}
          </span>
        </div>
        {onClose && (
          <button
            type="button"
            className="aud-icon-btn aud-close-btn"
            onClick={onClose}
            aria-label="Close Audience Tools controls"
            title="Close"
          >
            <X aria-hidden="true" />
          </button>
        )}
      </div>

      <SwitchRow
        label="Enable Audience Tools"
        hint="Let viewers draw, point, and post live callouts."
        checked={permissions.enabled}
        emphasis
        onToggle={() => toggle('enabled')}
      />

      <div className={`aud-pop-section${permissions.enabled ? '' : ' is-dim'}`}>
        <div className="aud-pop-section-label">Viewer capabilities</div>
        <div className="aud-pop-list">
          <SwitchRow
            label="Freehand drawing"
            checked={permissions.allowDraw}
            disabled={!permissions.enabled}
            onToggle={() => toggle('allowDraw')}
          />
          <SwitchRow
            label="Shapes"
            checked={permissions.allowShapes}
            disabled={!permissions.enabled}
            onToggle={() => toggle('allowShapes')}
          />
          <SwitchRow
            label="Text callouts"
            checked={permissions.allowText}
            disabled={!permissions.enabled}
            onToggle={() => toggle('allowText')}
          />
          <SwitchRow
            label="Animated textures"
            checked={permissions.allowTextures}
            disabled={!permissions.enabled || !permissions.allowDraw}
            onToggle={() => toggle('allowTextures')}
          />
        </div>
      </div>

      <div className="aud-pop-section">
        <div className="aud-pop-section-label">Auto-fade timer</div>
        <div className="aud-fade-pills" role="group" aria-label="Auto-fade timer">
          {AUDIENCE_FADE_PRESETS.map((secs) => {
            const selected = permissions.fadeSeconds === secs
            const label = secs === 0 ? 'Keep' : `${secs}s`
            return (
              <button
                key={secs}
                type="button"
                className={`aud-fade-pill${selected ? ' is-active' : ''}`}
                aria-pressed={selected}
                onClick={() => onChange({ ...permissions, fadeSeconds: secs })}
              >
                {label}
              </button>
            )
          })}
        </div>
      </div>

      {showOverlayOption && (
        <div className="aud-pop-section">
          <SwitchRow
            label="Show drawings on my screen"
            hint="Click-through overlay on your shared display."
            icon={<Monitor className="aud-pop-mini-icon" aria-hidden="true" />}
            checked={permissions.hostScreenOverlay}
            onToggle={() => toggle('hostScreenOverlay')}
          />
        </div>
      )}

      <div className="aud-pop-footer">
        <button
          type="button"
          className={`aud-pop-cta${paletteOpen ? ' is-active' : ''}`}
          onClick={onOpenPalette}
        >
          <Brush aria-hidden="true" />
          <span>
            {paletteOpen
              ? showOverlayOption
                ? 'Stop annotating'
                : 'Drawing active'
              : showOverlayOption
                ? 'Annotate on screen'
                : 'Annotate stream'}
          </span>
        </button>

        <button
          type="button"
          className="aud-pop-clear"
          disabled={activeCount === 0}
          onClick={onClearAll}
          title="Erase all active drawings immediately"
        >
          <Trash2 aria-hidden="true" />
          <span>Clear all</span>
        </button>
      </div>
    </div>
  )
}
