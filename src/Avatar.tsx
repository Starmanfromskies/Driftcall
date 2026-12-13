const palette = ['#b5f369', '#9dd6fd', '#ffcf81', '#c9afff', '#ffada8', '#a2ede0']
export function Avatar({
  user,
  size = 34,
  speaking = false,
}: {
  user: { id: number; displayName: string }
  size?: number
  speaking?: boolean
}) {
  return (
    <span
      aria-hidden
      className={speaking ? 'avatar speaking' : 'avatar'}
      style={{
        display: 'inline-grid',
        placeItems: 'center',
        flexShrink: 0,
        width: size,
        height: size,
        borderRadius: '50%',
        fontWeight: 720,
        letterSpacing: '-.04em',
        fontSize: size * 0.39,
        background: palette[(user.id - 1) % palette.length],
        color: '#19201e',
      }}
    >
      {user.displayName
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((s) => Array.from(s)[0])
        .join('')
        .toUpperCase()}
    </span>
  )
}
