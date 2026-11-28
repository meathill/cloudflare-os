import { useState } from 'react'
import { Link, useRouterState } from '@tanstack/react-router'
import { Desktop, FilmReel, Moon, Plug, Question, Sun } from '@phosphor-icons/react'
import { Tooltip } from '@cloudflare/kumo'
import UserMenu from '../UserMenu'
import { useTheme } from '../../ThemeContext'
import type { ThemeMode } from '../../theme'
import {
  ExpiredGatekeepersTooltip,
  expiredGatekeepersLabel,
  useExpiredAccounts,
} from '../ExpiredAccountsProvider'
import HelpGuideModal from './HelpGuideModal'
import ScriptStudioModal from './ScriptStudioModal'

const THEME_SEQUENCE: ThemeMode[] = ['system', 'light', 'dark']

function nextThemeMode(mode: ThemeMode): ThemeMode {
  return THEME_SEQUENCE[(THEME_SEQUENCE.indexOf(mode) + 1) % THEME_SEQUENCE.length]
}

function ThemeModeButton() {
  const { themeMode, resolvedThemeMode, setThemeMode } = useTheme()
  const themeLabels: Record<ThemeMode, string> = { system: '跟随系统', light: '浅色', dark: '深色' }
  const label = themeMode === 'system'
    ? `主题：跟随系统（${themeLabels[resolvedThemeMode]}）`
    : `主题：${themeLabels[themeMode]}`
  const nextMode = nextThemeMode(themeMode)

  return (
    <Tooltip
      content={`${label}。切换为${themeLabels[nextMode]}。`}
      render={(
        <button
          type="button"
          aria-label={`${label}。切换为${themeLabels[nextMode]}。`}
          onClick={() => setThemeMode(nextMode)}
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-kumo-inactive transition-colors hover:bg-kumo-tint hover:text-kumo-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kumo-ring focus-visible:ring-offset-2 focus-visible:ring-offset-kumo-elevated"
        >
          {themeMode === 'system' ? (
            <Desktop size={15} />
          ) : themeMode === 'dark' ? (
            <Moon size={15} />
          ) : (
            <Sun size={15} />
          )}
        </button>
      )}
    />
  )
}

function HelpButton({ onOpenHelp }: { onOpenHelp: () => void }) {
  return (
    <Tooltip
      content="帮助信息"
      render={(
        <button
          type="button"
          aria-label="帮助信息"
          onClick={onOpenHelp}
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-kumo-inactive transition-colors hover:bg-kumo-tint hover:text-kumo-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kumo-ring focus-visible:ring-offset-2 focus-visible:ring-offset-kumo-elevated"
        >
          <Question size={16} />
        </button>
      )}
    />
  )
}

function ScriptStudioButton({ onOpenStudio }: { onOpenStudio: () => void }) {
  return (
    <Tooltip
      content="剧作工坊 · A/B/C生产台"
      render={(
        <button
          type="button"
          onClick={onOpenStudio}
          aria-label="剧作工坊 · A/B/C生产台"
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-amber-600 dark:text-amber-400 transition-colors hover:bg-amber-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kumo-ring focus-visible:ring-offset-2 focus-visible:ring-offset-kumo-elevated"
        >
          <FilmReel size={16} weight="bold" />
        </button>
      )}
    />
  )
}

// Bottom strip on the sidebar: tiny iconography for connections, theme, and the user menu. Mirrors
// the very low-chrome bottom row in the reference design and surfaces Profile / Providers / Admin
// from the user-menu dropdown rather than duplicating them as separate icons.
function StripLink({
  to,
  label,
  tooltip,
  badgeDot = false,
  children,
}: {
  to: '/gatekeepers'
  label: string
  tooltip?: React.ReactNode
  badgeDot?: boolean
  children: React.ReactNode
}) {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const active = pathname === to
  return (
    <Tooltip content={tooltip ?? label}>
      <Link
        to={to}
        aria-label={label}
        className={[
          'relative flex h-8 w-8 items-center justify-center rounded-md transition-colors',
          active
            ? 'bg-kumo-fill text-kumo-brand'
            : 'text-kumo-inactive hover:bg-kumo-tint hover:text-kumo-default',
        ].join(' ')}
      >
        {children}
        {badgeDot && (
          <span
            aria-hidden="true"
            className="absolute right-1 top-1 h-2 w-2 rounded-full bg-kumo-danger ring-2 ring-kumo-elevated"
          />
        )}
      </Link>
    </Tooltip>
  )
}

export default function SidebarUtilityStrip({ collapsed = false }: { collapsed?: boolean }) {
  const [helpOpen, setHelpOpen] = useState(false)
  const [studioOpen, setStudioOpen] = useState(false)

  const expiredAccounts = useExpiredAccounts()
  const expiredCount = expiredAccounts.length
  const gatekeepersLabel = expiredGatekeepersLabel(expiredAccounts)
  const gatekeepersTooltip = expiredCount > 0
    ? <ExpiredGatekeepersTooltip accounts={expiredAccounts} />
    : 'Gatekeepers'

  return (
    <>
    <div
      className={[
        // shrink-0 + solid base so the strip is visually pinned above the scrolling rail body
        // and content can't bleed through it. Flat treatment — no top shadow.
        'shrink-0 flex items-center gap-1 border-t border-kumo-line bg-kumo-elevated px-3 py-2',
        collapsed ? 'flex-col justify-center gap-2 px-1.5' : '',
      ].join(' ')}
    >
      <StripLink
        to="/gatekeepers"
        label={gatekeepersLabel}
        tooltip={gatekeepersTooltip}
        badgeDot={expiredCount > 0}
      >
        <Plug size={15} />
      </StripLink>
      <ScriptStudioButton onOpenStudio={() => setStudioOpen(true)} />
      <HelpButton onOpenHelp={() => setHelpOpen(true)} />
      <div className={collapsed ? 'flex flex-col items-center gap-2' : 'ml-auto flex items-center gap-1'}>
        <ThemeModeButton />
        <UserMenu />
      </div>
      </div>
      <HelpGuideModal open={helpOpen} onOpenChange={setHelpOpen} />
      <ScriptStudioModal open={studioOpen} onOpenChange={setStudioOpen} />
    </>
  )
}
