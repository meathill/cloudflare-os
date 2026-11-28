import { useState, useEffect, useRef, type ChangeEvent } from 'react'
import { RpcStub } from 'capnweb'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { Switch, Textarea, Input, Button, Tabs, Loader, useKumoToastManager } from '@cloudflare/kumo'
import { Eye, Hexagon, MagnifyingGlass, ShieldWarning, UserPlus } from '@phosphor-icons/react'
import { useAuthenticatedApi } from './AuthContext'
import { ADMIN_CONNECTION_ID, AdminApi, AdminFormat, AdminResourceVendor, AdminSettingsView, AmbientGatekeeperMode, DeploymentUpdateStatus, MAX_INSTANCE_INSTRUCTIONS_LENGTH, MAX_ANNOUNCEMENT_LENGTH, MAX_SITE_NAME_LENGTH, DEFAULT_SITE_NAME, BannerColor, BANNER_COLORS, DEFAULT_BANNER_COLOR } from '@gadgets/workshop-shared/api'
import { useRefreshServerConfig } from './ServerConfigContext'
import { useUiFeatureFlag } from './FeatureFlagsContext'
import { applyAccentColor, DEFAULT_ACCENT_COLOR } from './theme'
import { cacheBustSiteLogoUrl, prepareSiteLogo } from './siteLogoUtils'
import SiteLogo from './components/SiteLogo'
import { useDocumentTitle } from './useDocumentTitle'
import AdminFormatsPanel from './components/format/AdminFormatsPanel'
import { AdminModelsPanel } from './features/ai-models/AdminModelsPanel'
import { AdminUpdatesPanel } from './features/deployment-updates/AdminUpdatesPanel'
import { AdminAuditPanel } from './features/admin-audit/AdminAuditPanel'
import { auditFilterOf } from './features/admin-audit/auditFilter'
import { auditSettingsOf, type AuditSettings } from './features/admin-audit/auditSettings'
import { AdminReportsPanel } from './features/admin-reports/AdminReportsPanel'
import { reportSearchOf } from './features/admin-reports/reportFilter'
import { reportRetentionOf, type ReportRetention } from './features/admin-reports/reportSettings'
import { latestReads } from './features/deployment-updates/latestReads'
import { probeRouterTag } from './features/deployment-updates/probeRouterTag'
import { RestrictedWebFetchCard } from './features/web-fetch/RestrictedWebFetchCard'
import { isAdminTab, resolveAdminTab } from './adminTab'
import { logRpcFailure } from './rpcErrors'
import AdminUsagePanel from './components/admin/AdminUsagePanel'
import GatekeeperAppPage from './GatekeeperAppPage'

// 有缘心之助：剧作引擎（GATEKEEPER_CUSTOM）的管理视图承载团队写作经验与贡献者白名单。
const WRITING_EXPERIENCE_APP_ID = 'custom'

// Preset accent colors offered in the Theme section ('' = default brand).
const ACCENT_PRESETS: { label: string; value: string }[] = [
  { label: '默认', value: '' },
  { label: '蓝色', value: '#3b82f6' },
  { label: '绿色', value: '#16a34a' },
  { label: '紫色', value: '#7c3aed' },
  { label: '粉色', value: '#db2777' },
  { label: '青色', value: '#0d9488' },
]

const BANNER_LABELS: Record<BannerColor, string> = {
  neutral: '中性', info: '信息', success: '成功', warning: '警告', danger: '危险', brand: '品牌',
}

// Swatch background per banner color, matching AnnouncementBanner's accent styles.
const BANNER_SWATCH: Record<BannerColor, string> = {
  neutral: 'var(--color-kumo-tint)',
  info: 'var(--color-kumo-info)',
  success: 'var(--color-kumo-success)',
  warning: 'var(--color-kumo-warning)',
  danger: 'var(--color-kumo-danger)',
  brand: 'var(--color-accent-100)',
}

export default function AdminPage() {
  const { authenticatedApi, isAdmin, currentUser, isCurrentUserConfirmed } = useAuthenticatedApi()
  const toasts = useKumoToastManager()
  const refreshServerConfig = useRefreshServerConfig()
  useDocumentTitle('管理后台')

  // The admin capability (minted once via getAdminApi; null until loaded / for non-admins). Wrapped
  // in an object so useState doesn't treat the (callable) RPC stub as a state updater function.
  const [admin, setAdmin] = useState<{ api: RpcStub<AdminApi> } | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)

  // System-prompt instructions: last-saved value + current editor draft.
  const [savedInstructions, setSavedInstructions] = useState('')
  const [instructionsDraft, setInstructionsDraft] = useState('')
  const [savingInstructions, setSavingInstructions] = useState(false)

  // What a workspace that has observed restricted data may still fetch.
  const [restrictedWebFetchHosts, setRestrictedWebFetchHosts] = useState<string[]>([])
  const [restrictedWebFetchApprovals, setRestrictedWebFetchApprovals] = useState(false)

  // Top-bar notice: last-saved value + current editor draft.
  const [savedAnnouncement, setSavedAnnouncement] = useState('')
  const [announcementDraft, setAnnouncementDraft] = useState('')
  const [savingAnnouncement, setSavingAnnouncement] = useState(false)

  // Full-width banner: last-saved value + current editor draft (text + accent color).
  const [savedBanner, setSavedBanner] = useState<{ text: string; color: BannerColor }>({ text: '', color: DEFAULT_BANNER_COLOR })
  const [bannerTextDraft, setBannerTextDraft] = useState('')
  const [bannerColorDraft, setBannerColorDraft] = useState<BannerColor>(DEFAULT_BANNER_COLOR)
  const [savingBanner, setSavingBanner] = useState(false)

  // Accent (brand) color: '' means the default theme. Live-previewed while editing.
  const [savedAccent, setSavedAccent] = useState('')
  const [accentDraft, setAccentDraft] = useState('')
  const [savingAccent, setSavingAccent] = useState(false)

  // Site name (shown next to the top-bar logo): last-saved value + current editor draft.
  const [savedSiteName, setSavedSiteName] = useState('')
  const [siteNameDraft, setSiteNameDraft] = useState('')
  const [savingSiteName, setSavingSiteName] = useState(false)

  // Current custom logo URL. Uploads are normalized to PNG before crossing the RPC boundary.
  const [siteLogoUrl, setSiteLogoUrl] = useState<string | null>(null)
  const [savingSiteLogo, setSavingSiteLogo] = useState(false)
  const siteLogoInputRef = useRef<HTMLInputElement>(null)

  // Whether new account signups are allowed.
  const [signupsEnabled, setSignupsEnabled] = useState(true)
  const [savingSignups, setSavingSignups] = useState(false)

  // Whether users may search the user directory to find collaborators.
  const [userSearchEnabled, setUserSearchEnabled] = useState(false)
  const [savingUserSearch, setSavingUserSearch] = useState(false)

  // Whether gadgets may be shared to view only, as static snapshots.
  const [snapshotSharingEnabled, setSnapshotSharingEnabled] = useState(true)
  const [savingSnapshotSharing, setSavingSnapshotSharing] = useState(false)

  // Gatekeeper resource config, and the set of resource keys ("vendorId\u0000urlPattern") busy toggling.
  const [resourceVendors, setResourceVendors] = useState<AdminResourceVendor[]>([])
  const [resourceBusy, setResourceBusy] = useState<Set<string>>(new Set())

  // The update status of a deployment the deploy flow installed, null for any other deployment.
  // Loaded beside the settings but never holding them up, so it may still be pending.
  const [updateStatus, setUpdateStatus] = useState<DeploymentUpdateStatus | null | 'pending'>('pending')
  // Only the latest re-read applies, and a setting whose re-read a later one replaced is shown as
  // saved only once that later one has applied.
  const [reloadUpdateStatus] = useState(() => latestReads<DeploymentUpdateStatus | null>(setUpdateStatus))

  // The admin access level and audit retention, null while the backend is older than the admin
  // audit log and has no Audit tab.
  const [auditSettings, setAuditSettings] = useState<AuditSettings | null>(null)
  // Only the latest re-read applies (see latestReads).
  const [reloadAuditSettings] = useState(() =>
    latestReads<AdminSettingsView>((view) => setAuditSettings(auditSettingsOf(view))))

  // How long feedback reports are kept, null while the backend has no feedback report store or takes no
  // reports, and so no Reports tab.
  const [reportRetention, setReportRetention] = useState<ReportRetention | null>(null)
  const [reloadReportRetention] = useState(() =>
    latestReads<AdminSettingsView>((view) => setReportRetention(reportRetentionOf(view))))
  // The Reports tab's retention, null too while the user's `feedback-reports` flag is off.
  const reportsTab = useUiFeatureFlag('feedback-reports').enabled ? reportRetention : null

  // The tab lives in the URL so the notice can link to one, and so do the Audit tab's filters and
  // the Reports tab's, with the report that is open; changing any of them stays on the same route,
  // which keeps this component and its drafts.
  const navigate = useNavigate()
  const search = useSearch({ from: '/admin' })
  const auditFilter = auditFilterOf(search)
  const { report: openReportId, ...reportFilter } = reportSearchOf(search)
  const activeTab = resolveAdminTab(search.tab, {
    updatesAvailable: updateStatus === 'pending' ? 'pending' : updateStatus !== null,
    auditAvailable: auditSettings !== null,
    reportsAvailable: reportsTab !== null,
  })
  const handleTabChange = (tab: string) => {
    if (isAdminTab(tab)) void navigate({ to: '/admin', search: { tab }, replace: true })
  }

  // Promoted output formats, in menu order (see AdminFormatsPanel).
  const [formats, setFormats] = useState<AdminFormat[]>([])

  // The models the deployment provides through AI Gateway; absent outside AI Gateway mode (see
  // AdminModelsPanel).
  const [gatewayModels, setGatewayModels] = useState<AdminSettingsView['gatewayModels']>(undefined)
  // Re-reads can overlap, since leaving the Models tab drops the panel's in-flight state, and an
  // earlier one answering last must not replace what a later one showed.
  const gatewayModelsRead = useRef(0)

  const resourceKey = (vendorId: string, urlPattern: string) => `${vendorId}\u0000${urlPattern}`

  // Populate all editor state from a freshly-fetched settings view.
  const applySettings = (view: Awaited<ReturnType<RpcStub<AdminApi>['getSettings']>>) => {
    setSignupsEnabled(view.signupsEnabled)
    setUserSearchEnabled(view.userSearchEnabled)
    setSnapshotSharingEnabled(view.snapshotSharingEnabled)
    setSavedSiteName(view.siteName)
    setSiteNameDraft(view.siteName)
    setSiteLogoUrl(view.siteLogo?.url ?? null)
    setResourceVendors(view.resourceVendors)
    setSavedInstructions(view.instanceInstructions)
    setInstructionsDraft(view.instanceInstructions)
    setRestrictedWebFetchHosts(view.restrictedWebFetchHosts)
    setRestrictedWebFetchApprovals(view.restrictedWebFetchApprovals)
    setSavedAnnouncement(view.announcement)
    setAnnouncementDraft(view.announcement)
    setSavedBanner(view.banner)
    setBannerTextDraft(view.banner.text)
    setBannerColorDraft(view.banner.color)
    setSavedAccent(view.accentColor)
    setAccentDraft(view.accentColor)
    setFormats(view.formats)
    setGatewayModels(view.gatewayModels)
    setAuditSettings(auditSettingsOf(view))
    setReportRetention(reportRetentionOf(view))
  }

  // Mint the admin capability once (the access check happens server-side) and load settings.
  useEffect(() => {
    if (!isAdmin) {
      setLoading(false)
      return
    }
    let cancelled = false
    let stub: RpcStub<AdminApi> | null = null
    ;(async () => {
      try {
        const api = await authenticatedApi.getAdminApi()
        if (cancelled) {
          api?.[Symbol.dispose]?.()
          return
        }
        if (!api) {
          setLoadError(true)
          return
        }
        stub = api
        setAdmin({ api })
        // A backend older than the update check rejects this as an unknown method mid-rollout; any
        // failure means no Updates tab rather than a page that fails to load.
        probeRouterTag().then(() => api.getUpdateStatus()).then(
          (status) => { if (!cancelled) setUpdateStatus(status) },
          (err) => {
            if (cancelled) return
            logRpcFailure('Failed to read the deployment update status:', err)
            setUpdateStatus(null)
          },
        )
        applySettings(await api.getSettings())
      } catch (err) {
        if (!cancelled) {
          console.error('Failed to load admin settings:', err)
          setLoadError(true)
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
      stub?.[Symbol.dispose]?.()
    }
  }, [isAdmin, authenticatedApi])

  // Live-preview the draft accent color across the whole app while the admin page is open. On leave
  // (or before each change) revert to the last-saved value so an unsaved preview doesn't stick.
  useEffect(() => {
    applyAccentColor(accentDraft)
    return () => { applyAccentColor(savedAccent) }
  }, [accentDraft, savedAccent])

  // Re-fetch policy: one toggle can affect other resource rows or remove a legacy restriction.
  // Leaves the General-tab drafts untouched.
  const reloadResources = async () => {
    if (!admin) return
    const view = await admin.api.getSettings()
    setResourceVendors(view.resourceVendors)
  }

  const handleResourceToggle = async (vendorId: string, urlPattern: string, enabled: boolean) => {
    if (!admin) return
    const key = resourceKey(vendorId, urlPattern)
    setResourceBusy((prev) => new Set(prev).add(key))
    // Optimistic update.
    setResourceVendors((prev) =>
      prev.map((v) =>
        v.vendorId !== vendorId || v.autoProvisions
          ? v
          : { ...v, resources: v.resources.map((r) => ((r.resourceTypeId ?? r.urlPattern) === urlPattern ? { ...r, enabled } : r)) }
      )
    )
    try {
      await admin.api.setResourceEnabled(vendorId, urlPattern, enabled)
      await reloadResources().catch(() => {
        toasts.add({
          title: 'Change saved, but resource settings could not be refreshed. Reload this page.',
          variant: 'error',
        })
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Update failed'
      toasts.add({ title: message, variant: 'error' })
      await reloadResources().catch(() => {})
    } finally {
      setResourceBusy((prev) => {
        const next = new Set(prev)
        next.delete(key)
        return next
      })
    }
  }

  const handleGatekeeperToggle = async (vendorId: string, enabled: boolean) => {
    if (!admin) return
    const key = `gk\u0000${vendorId}`
    setResourceBusy((prev) => new Set(prev).add(key))
    setResourceVendors((prev) =>
      prev.map((v) => (v.vendorId === vendorId && !v.autoProvisions ? { ...v, enabled } : v))
    )
    try {
      await admin.api.setGatekeeperMode(vendorId, enabled ? 'enabled' : 'disabled')
      // The admin connection's switch is also in the server config this page's other views read.
      if (vendorId === ADMIN_CONNECTION_ID) refreshServerConfig()
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Update failed'
      toasts.add({ title: message, variant: 'error' })
      await reloadResources().catch(() => {})
    } finally {
      setResourceBusy((prev) => {
        const next = new Set(prev)
        next.delete(key)
        return next
      })
    }
  }

  const handleGatekeeperMode = async (vendorId: string, mode: AmbientGatekeeperMode) => {
    if (!admin) return
    const key = `gk\u0000${vendorId}`
    setResourceBusy((prev) => new Set(prev).add(key))
    setResourceVendors((prev) =>
      prev.map((v) => (v.vendorId === vendorId && v.autoProvisions ? { ...v, ambientMode: mode } : v))
    )
    try {
      await admin.api.setGatekeeperMode(vendorId, mode)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Update failed'
      toasts.add({ title: message, variant: 'error' })
      await reloadResources().catch(() => {})
    } finally {
      setResourceBusy((prev) => {
        const next = new Set(prev)
        next.delete(key)
        return next
      })
    }
  }

  const handleSaveAnnouncement = async () => {
    if (!admin) return
    setSavingAnnouncement(true)
    try {
      await admin.api.setAnnouncement(announcementDraft)
      setSavedAnnouncement(announcementDraft)
      toasts.add({ title: '公告已保存', variant: 'success' })
    } catch (err) {
      const message = err instanceof Error ? err.message : '保存公告失败'
      toasts.add({ title: message, variant: 'error' })
    } finally {
      setSavingAnnouncement(false)
    }
  }

  const bannerDirty =
    bannerTextDraft !== savedBanner.text || bannerColorDraft !== savedBanner.color

  const handleSaveBanner = async () => {
    if (!admin) return
    setSavingBanner(true)
    try {
      await admin.api.setBanner(bannerTextDraft, bannerColorDraft)
      setSavedBanner({ text: bannerTextDraft, color: bannerColorDraft })
      toasts.add({ title: '横幅已保存', variant: 'success' })
    } catch (err) {
      const message = err instanceof Error ? err.message : '保存横幅失败'
      toasts.add({ title: message, variant: 'error' })
    } finally {
      setSavingBanner(false)
    }
  }

  const accentDirty = accentDraft !== savedAccent

  const handleSaveAccent = async () => {
    if (!admin) return
    setSavingAccent(true)
    try {
      await admin.api.setAccentColor(accentDraft)
      setSavedAccent(accentDraft)
      toasts.add({ title: '强调色已保存', variant: 'success' })
    } catch (err) {
      const message = err instanceof Error ? err.message : '保存强调色失败'
      toasts.add({ title: message, variant: 'error' })
    } finally {
      setSavingAccent(false)
    }
  }

  const handleSignupsToggle = async (enabled: boolean) => {
    if (!admin) return
    setSavingSignups(true)
    setSignupsEnabled(enabled) // optimistic
    try {
      await admin.api.setSignupsEnabled(enabled)
    } catch (err) {
      setSignupsEnabled(!enabled) // revert
      const message = err instanceof Error ? err.message : 'Update failed'
      toasts.add({ title: message, variant: 'error' })
    } finally {
      setSavingSignups(false)
    }
  }

  const handleUserSearchToggle = async (enabled: boolean) => {
    if (!admin) return
    setSavingUserSearch(true)
    setUserSearchEnabled(enabled) // optimistic
    try {
      await admin.api.setUserSearchEnabled(enabled)
    } catch (err) {
      setUserSearchEnabled(!enabled) // revert
      const message = err instanceof Error ? err.message : 'Update failed'
      toasts.add({ title: message, variant: 'error' })
    } finally {
      setSavingUserSearch(false)
    }
  }

  const handleSnapshotSharingToggle = async (enabled: boolean) => {
    if (!admin) return
    setSavingSnapshotSharing(true)
    setSnapshotSharingEnabled(enabled) // optimistic
    try {
      await admin.api.setSnapshotSharingEnabled(enabled)
    } catch (err) {
      setSnapshotSharingEnabled(!enabled) // revert
      const message = err instanceof Error ? err.message : 'Update failed'
      toasts.add({ title: message, variant: 'error' })
    } finally {
      setSavingSnapshotSharing(false)
    }
  }

  const handleSaveSiteName = async () => {
    if (!admin) return
    setSavingSiteName(true)
    try {
      await admin.api.setSiteName(siteNameDraft)
      setSavedSiteName(siteNameDraft)
      toasts.add({ title: '站点名称已保存', variant: 'success' })
    } catch (err) {
      const message = err instanceof Error ? err.message : '保存站点名称失败'
      toasts.add({ title: message, variant: 'error' })
    } finally {
      setSavingSiteName(false)
    }
  }

  const handleSiteLogoChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !admin) return

    setSavingSiteLogo(true)
    try {
      const data = await prepareSiteLogo(file)
      const logo = await admin.api.setSiteLogo(data)
      setSiteLogoUrl(logo ? cacheBustSiteLogoUrl(logo.url) : null)
      toasts.add({ title: '标志已保存', variant: 'success' })
    } catch (err) {
      const message = err instanceof Error ? err.message : '保存标志失败'
      toasts.add({ title: message, variant: 'error' })
    } finally {
      setSavingSiteLogo(false)
    }
  }

  const handleRemoveSiteLogo = async () => {
    if (!admin) return
    setSavingSiteLogo(true)
    try {
      await admin.api.setSiteLogo(null)
      setSiteLogoUrl(null)
      toasts.add({ title: '已恢复默认标志', variant: 'success' })
    } catch (err) {
      const message = err instanceof Error ? err.message : '移除标志失败'
      toasts.add({ title: message, variant: 'error' })
    } finally {
      setSavingSiteLogo(false)
    }
  }

  const handleSaveInstructions = async () => {
    if (!admin) return
    setSavingInstructions(true)
    try {
      await admin.api.setInstanceInstructions(instructionsDraft)
      setSavedInstructions(instructionsDraft)
      toasts.add({ title: '系统提示词指令已保存', variant: 'success' })
    } catch (err) {
      const message = err instanceof Error ? err.message : '保存指令失败'
      toasts.add({ title: message, variant: 'error' })
    } finally {
      setSavingInstructions(false)
    }
  }

  if (!isAdmin) {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-16 text-center">
        <ShieldWarning size={32} className="mx-auto text-kumo-subtle mb-3" />
        <p className="text-sm text-kumo-default">你无权访问此页面。</p>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center min-h-[60vh]">
        <p className="text-kumo-subtle">正在加载管理设置…</p>
      </div>
    )
  }

  if (loadError || !admin) {
    return (
      <div className="mx-auto w-full max-w-[1040px] px-4 sm:px-8 py-16 text-center">
        <p className="text-sm text-kumo-danger">加载管理设置时出错。</p>
        <button onClick={() => window.location.reload()} className="text-kumo-brand mt-2 text-sm underline">
          重试
        </button>
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-[1040px] px-4 sm:px-8 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-kumo-default">管理后台</h1>
        <p className="text-sm text-kumo-subtle mt-1">
          部署全局设置。更改将在所有用户下次连接时生效。
        </p>
      </div>

      <Tabs
        variant="underline"
        value={activeTab}
        onValueChange={handleTabChange}
        tabs={[
          { value: 'general', label: '常规' },
          { value: 'usage', label: '用户与计费' },
          { value: 'experience', label: '写作经验' },
          { value: 'gatekeepers', label: '连接服务' },
          { value: 'formats', label: '格式' },
          { value: 'models', label: '模型' },
          { value: 'access', label: '访问权限' },
          ...(auditSettings !== null ? [{ value: 'audit', label: '审计' }] : []),
          ...(reportsTab !== null ? [{ value: 'reports', label: '反馈' }] : []),
          // Also listed while a requested Updates tab waits for the status, so it shows as selected.
          ...(activeTab === 'updates' || (updateStatus !== null && updateStatus !== 'pending')
            ? [{ value: 'updates', label: '更新' }]
            : []),
        ]}
      />

      {/* Deploy-flow updates */}
      {activeTab === 'updates' && (
        updateStatus === 'pending' || updateStatus === null
          ? (
            <div className="flex justify-center py-16">
              <Loader size="lg" />
            </div>
          )
          : (
            <AdminUpdatesPanel
              admin={admin.api}
              status={updateStatus}
              onChanged={() => reloadUpdateStatus(() => admin.api.getUpdateStatus())}
            />
          )
      )}

      {/* Admin audit log, inspection access and retention */}
      {activeTab === 'audit' && auditSettings !== null && (
        <AdminAuditPanel
          admin={admin.api}
          userId={isCurrentUserConfirmed ? currentUser?.id : undefined}
          settings={auditSettings}
          onSettingsChanged={() => reloadAuditSettings(() => admin.api.getSettings())}
          filter={auditFilter}
          onFilterChange={(filter) => void navigate({ to: '/admin', search: { tab: 'audit', ...filter }, replace: true })}
        />
      )}

      {/* Feedback reports and their retention */}
      {activeTab === 'reports' && reportsTab !== null && (
        <AdminReportsPanel
          admin={admin.api}
          retention={reportsTab}
          onSettingsChanged={() => reloadReportRetention(() => admin.api.getSettings())}
          filter={reportFilter}
          // Keeps the open report out of the URL: a change of filter is made from the list.
          onFilterChange={(filter) => void navigate({ to: '/admin', search: { tab: 'reports', ...filter }, replace: true })}
          reportId={openReportId}
        />
      )}

      {/* 用量统计看板 */}
      {activeTab === 'usage' && admin && (
        <AdminUsagePanel admin={admin.api} />
      )}

      {/* 预付费计费：方案、手动加额度、流水 */}

      {/* 团队写作经验：只在管理后台可见 */}
      {activeTab === 'experience' && (
        <div className="h-[75vh] overflow-hidden rounded-xl border border-kumo-line">
          <GatekeeperAppPage appId={WRITING_EXPERIENCE_APP_ID} path="" surface="admin" />
        </div>
      )}

      {/* Standard output formats */}
      {activeTab === 'formats' && admin && (
        <AdminFormatsPanel
          admin={admin.api}
          formats={formats}
          onChanged={async () => { setFormats((await admin.api.getSettings()).formats) }}
        />
      )}

      {/* AI Gateway models */}
      {activeTab === 'models' && (
        <AdminModelsPanel
          admin={admin.api}
          gatewayModels={gatewayModels}
          onChanged={async () => {
            const read = ++gatewayModelsRead.current
            const view = await admin.api.getSettings()
            if (read === gatewayModelsRead.current) setGatewayModels(view.gatewayModels)
          }}
        />
      )}

      {/* Sign-ups and user search */}
      {activeTab === 'access' && (
        <>
          <div className="bg-kumo-elevated border border-kumo-line rounded-xl p-6">
            <div className="flex items-center gap-4">
              <div className="w-9 h-9 rounded-lg flex-shrink-0 flex items-center justify-center bg-kumo-tint">
                <UserPlus size={18} className="text-kumo-subtle" />
              </div>
              <div className="flex-1 min-w-0">
                <h2 className="text-lg font-semibold text-kumo-strong">允许新用户注册</h2>
                <p className="text-sm text-kumo-subtle mt-0.5">
                  关闭后，现有用户仍可登录，但不能创建新账号。
                </p>
              </div>
              <Switch
                aria-label="允许新用户注册"
                checked={signupsEnabled}
                disabled={savingSignups}
                onCheckedChange={handleSignupsToggle}
              />
            </div>
          </div>

          <div className="bg-kumo-elevated border border-kumo-line rounded-xl p-6">
            <div className="flex items-center gap-4">
              <div className="w-9 h-9 rounded-lg flex-shrink-0 flex items-center justify-center bg-kumo-tint">
                <MagnifyingGlass size={18} className="text-kumo-subtle" />
              </div>
              <div className="flex-1 min-w-0">
                <h2 className="text-lg font-semibold text-kumo-strong">允许搜索用户</h2>
                <p className="text-sm text-kumo-subtle mt-0.5">
                  允许用户分享工作区时按姓名或邮箱查找其他账号。关闭后，只能通过完整用户名或邮箱邀请。更改将在用户下次连接时生效。
                </p>
              </div>
              <Switch
                aria-label="允许搜索用户"
                checked={userSearchEnabled}
                disabled={savingUserSearch}
                onCheckedChange={handleUserSearchToggle}
              />
            </div>
          </div>

          <div className="bg-kumo-elevated border border-kumo-line rounded-xl p-6">
            <div className="flex items-center gap-4">
              <div className="w-9 h-9 rounded-lg flex-shrink-0 flex items-center justify-center bg-kumo-tint">
                <Eye size={18} className="text-kumo-subtle" />
              </div>
              <div className="flex-1 min-w-0">
                <h2 className="text-lg font-semibold text-kumo-strong">允许仅查看的应用分享</h2>
                <p className="text-sm text-kumo-subtle mt-0.5">
                  允许分享应用的只读快照：快照把应用已保存的数据展示给接收者，不检查其对应用连接的访问权限。
                  关闭后，应用只能以完整使用权限分享，已有的仅查看分享在重新开启前将无法打开。
                </p>
              </div>
              <Switch
                aria-label="允许仅查看的应用分享"
                checked={snapshotSharingEnabled}
                disabled={savingSnapshotSharing}
                onCheckedChange={handleSnapshotSharingToggle}
              />
            </div>
          </div>
        </>
      )}

      {/* Site name */}
      {activeTab === 'general' && (
        <div className="bg-kumo-elevated border border-kumo-line rounded-xl p-6">
          <h2 className="text-lg font-semibold text-kumo-strong mb-1">站点名称</h2>
          <p className="text-sm text-kumo-subtle mb-5">
            显示在顶部栏的标志旁。留空则使用默认名称（&ldquo;{DEFAULT_SITE_NAME}&rdquo;）。更改将在用户下次连接时生效。
          </p>

          <Input
            value={siteNameDraft}
            onChange={(e) => setSiteNameDraft(e.target.value)}
            placeholder={DEFAULT_SITE_NAME}
            maxLength={MAX_SITE_NAME_LENGTH}
          />

          <div className="flex items-center justify-end mt-4 gap-2">
            {siteNameDraft !== savedSiteName && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSiteNameDraft(savedSiteName)}
                disabled={savingSiteName}
              >
                重置
              </Button>
            )}
            <Button
              variant="primary"
              size="sm"
              onClick={handleSaveSiteName}
              loading={savingSiteName}
              disabled={siteNameDraft === savedSiteName}
            >
              保存
            </Button>
          </div>
        </div>
      )}

      {/* Site logo */}
      {activeTab === 'general' && (
        <div className="bg-kumo-elevated border border-kumo-line rounded-xl p-6">
          <h2 className="text-lg font-semibold text-kumo-strong mb-1">标志</h2>
          <p className="text-sm text-kumo-subtle mb-5">
            显示在应用界面、登录页面和浏览器标签页。图片会等比例缩放并转换为静态 PNG，建议使用正方形图片。更改将在用户下次连接时生效。
          </p>

          <div className="flex flex-wrap items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center rounded-xl border border-kumo-line bg-kumo-base p-2">
              <SiteLogo size={40} srcOverride={siteLogoUrl}>
                <Hexagon size={32} weight="bold" className="text-kumo-brand" />
              </SiteLogo>
            </div>
            <input
              ref={siteLogoInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              className="hidden"
              disabled={savingSiteLogo}
              onChange={handleSiteLogoChange}
            />
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => siteLogoInputRef.current?.click()}
                loading={savingSiteLogo}
                disabled={savingSiteLogo}
              >
                {siteLogoUrl ? '更换标志' : '上传标志'}
              </Button>
              {siteLogoUrl && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleRemoveSiteLogo}
                  disabled={savingSiteLogo}
                >
                  恢复默认
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Theme / accent color */}
      {activeTab === 'general' && (
        <div className="bg-kumo-elevated border border-kumo-line rounded-xl p-6">
          <h2 className="text-lg font-semibold text-kumo-strong mb-1">主题</h2>
          <p className="text-sm text-kumo-subtle mb-5">
            用于按钮、链接和高亮的强调色。此处可实时预览，点击保存后将在用户下次连接时生效。背景保持默认暖色主题。
          </p>

          <div className="flex flex-wrap items-center gap-2 mb-4">
            {ACCENT_PRESETS.map((preset) => {
              const selected = accentDraft === preset.value
              const swatch = preset.value || DEFAULT_ACCENT_COLOR
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setAccentDraft(preset.value)}
                  className={`flex items-center gap-2 pl-1.5 pr-3 py-1.5 rounded-full border text-xs font-medium transition-colors ${
                    selected
                      ? 'border-kumo-default text-kumo-default bg-kumo-tint'
                      : 'border-kumo-line text-kumo-subtle hover:bg-kumo-tint'
                  }`}
                >
                  <span
                    className="w-4 h-4 rounded-full border border-kumo-line"
                    style={{ background: swatch }}
                  />
                  {preset.label}
                </button>
              )
            })}
          </div>

          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 text-sm text-kumo-default cursor-pointer">
              <input
                type="color"
                value={accentDraft || DEFAULT_ACCENT_COLOR}
                onChange={(e) => setAccentDraft(e.target.value)}
                className="w-9 h-9 rounded-md border border-kumo-line bg-transparent cursor-pointer p-0.5"
              />
              自定义
            </label>
            <span className="text-xs font-mono text-kumo-subtle">
              {accentDraft || `${DEFAULT_ACCENT_COLOR}（默认）`}
            </span>
            <div className="flex-1" />
            {accentDirty && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setAccentDraft(savedAccent)}
                disabled={savingAccent}
              >
                重置
              </Button>
            )}
            <Button
              variant="primary"
              size="sm"
              onClick={handleSaveAccent}
              loading={savingAccent}
              disabled={!accentDirty}
            >
              保存
            </Button>
          </div>
        </div>
      )}

      {/* Full-width banner */}
      {activeTab === 'general' && (
        <div className="bg-kumo-elevated border border-kumo-line rounded-xl p-6">
          <h2 className="text-lg font-semibold text-kumo-strong mb-1">横幅</h2>
          <p className="text-sm text-kumo-subtle mb-5">
            显示在应用顶部的可关闭横幅，登录前后均可见。支持 Markdown 和链接，留空则隐藏。更改将在用户下次连接时生效。
          </p>

          <Textarea
            className="w-full"
            value={bannerTextDraft}
            onValueChange={setBannerTextDraft}
            rows={1}
            placeholder={'例如：🎉 蓝图现已支持导入 — [了解更多](https://example.com)。'}
            maxLength={MAX_ANNOUNCEMENT_LENGTH}
            error={
              bannerTextDraft.length > MAX_ANNOUNCEMENT_LENGTH
                ? `超出 ${bannerTextDraft.length - MAX_ANNOUNCEMENT_LENGTH} 个字符`
                : undefined
            }
          />

          <div className="mt-4 flex items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs font-medium text-kumo-subtle mb-2">类型</p>
              <div className="flex flex-wrap items-center gap-2">
                {BANNER_COLORS.map((c) => {
                  const selected = bannerColorDraft === c
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setBannerColorDraft(c)}
                      className={`flex items-center gap-2 pl-1.5 pr-3 py-1.5 rounded-full border text-xs font-medium transition-colors ${
                        selected
                          ? 'border-kumo-default text-kumo-default bg-kumo-tint'
                          : 'border-kumo-line text-kumo-subtle hover:bg-kumo-tint'
                      }`}
                    >
                      <span
                        className="w-4 h-4 rounded-full border border-kumo-line"
                        style={{ background: BANNER_SWATCH[c] }}
                      />
                      {BANNER_LABELS[c]}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="flex items-center gap-2 flex-shrink-0">
              {bannerDirty && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setBannerTextDraft(savedBanner.text)
                    setBannerColorDraft(savedBanner.color)
                  }}
                  disabled={savingBanner}
                >
                  重置
                </Button>
              )}
              <Button
                variant="primary"
                size="sm"
                onClick={handleSaveBanner}
                loading={savingBanner}
                disabled={!bannerDirty || bannerTextDraft.length > MAX_ANNOUNCEMENT_LENGTH}
              >
                保存
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Top-bar notice */}
      {activeTab === 'general' && (
        <div className="bg-kumo-elevated border border-kumo-line rounded-xl p-6">
          <h2 className="text-lg font-semibold text-kumo-strong mb-1">顶部栏通知</h2>
          <p className="text-sm text-kumo-subtle mb-5">
            居中显示在顶部导航栏。支持 Markdown 和链接，请保持简短以适应单行显示。留空则不显示。更改将在用户下次连接时生效。
          </p>

          <Textarea
            className="w-full"
            value={announcementDraft}
            onValueChange={setAnnouncementDraft}
            rows={1}
            placeholder={'例如：周六将进行计划维护，请查看[状态](https://status.example.com)。'}
            maxLength={MAX_ANNOUNCEMENT_LENGTH}
            error={
              announcementDraft.length > MAX_ANNOUNCEMENT_LENGTH
                ? `超出 ${announcementDraft.length - MAX_ANNOUNCEMENT_LENGTH} 个字符`
                : undefined
            }
          />

          <div className="flex items-center justify-between mt-3">
            <span className="text-xs text-kumo-subtle">
              {announcementDraft.length.toLocaleString()} / {MAX_ANNOUNCEMENT_LENGTH.toLocaleString()} 个字符
            </span>
            <div className="flex items-center gap-2">
              {announcementDraft !== savedAnnouncement && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setAnnouncementDraft(savedAnnouncement)}
                  disabled={savingAnnouncement}
                >
                  重置
                </Button>
              )}
              <Button
                variant="primary"
                size="sm"
                onClick={handleSaveAnnouncement}
                loading={savingAnnouncement}
                disabled={
                  announcementDraft === savedAnnouncement ||
                  announcementDraft.length > MAX_ANNOUNCEMENT_LENGTH
                }
              >
                保存
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Agent system prompt additions */}
      {activeTab === 'general' && (
      <div className="bg-kumo-elevated border border-kumo-line rounded-xl p-6">
        <h2 className="text-lg font-semibold text-kumo-strong mb-1">智能体指令</h2>
        <p className="text-sm text-kumo-subtle mb-5">
          附加到此部署中每个智能体系统提示词的指令，可用于提供特定背景、约定或限制。
        </p>

        <Textarea
          className="w-full"
          value={instructionsDraft}
          onValueChange={setInstructionsDraft}
          rows={6}
          placeholder={'例如：某物流公司帮助小型企业进行国际运输。\n我们的团队负责构建内部工具和运输追踪看板。'}
          maxLength={MAX_INSTANCE_INSTRUCTIONS_LENGTH}
          error={
            instructionsDraft.length > MAX_INSTANCE_INSTRUCTIONS_LENGTH
              ? `超出 ${instructionsDraft.length - MAX_INSTANCE_INSTRUCTIONS_LENGTH} 个字符`
              : undefined
          }
        />

        <div className="flex items-center justify-between mt-3">
          <span className="text-xs text-kumo-subtle">
            {instructionsDraft.length.toLocaleString()} / {MAX_INSTANCE_INSTRUCTIONS_LENGTH.toLocaleString()} 个字符
          </span>
          <div className="flex items-center gap-2">
            {instructionsDraft !== savedInstructions && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setInstructionsDraft(savedInstructions)}
                disabled={savingInstructions}
              >
                重置
              </Button>
            )}
            <Button
              variant="primary"
              size="sm"
              onClick={handleSaveInstructions}
              loading={savingInstructions}
              disabled={
                instructionsDraft === savedInstructions ||
                instructionsDraft.length > MAX_INSTANCE_INSTRUCTIONS_LENGTH
              }
            >
              保存
            </Button>
          </div>
        </div>
      </div>
      )}

      {activeTab === 'general' && (
        <RestrictedWebFetchCard
          admin={admin.api}
          hosts={restrictedWebFetchHosts}
          onSaved={setRestrictedWebFetchHosts}
          approvals={restrictedWebFetchApprovals}
          onApprovalsSaved={setRestrictedWebFetchApprovals}
        />
      )}

      {/* Gatekeeper resources */}
      {activeTab === 'gatekeepers' && (
        <div className="bg-kumo-elevated border border-kumo-line rounded-xl p-6">
          <h2 className="text-lg font-semibold text-kumo-strong mb-1">连接服务</h2>
          <p className="text-sm text-kumo-subtle mb-5">
            为各服务启用或关闭连接器和资源类型。自动配置的连接服务（如知识库）有三种模式：禁用、可选或为所有人启用。更改不会撤销应用已获得的访问权限。
          </p>

          {resourceVendors.length === 0 && (
            <p className="text-sm text-kumo-subtle">
              此部署未安装可配置的连接服务。
            </p>
          )}

          <div className="space-y-6">
            {resourceVendors.map((vendor) => {
              const gkKey = `gk\u0000${vendor.vendorId}`

              // Auto-provisioned ("ambient") gatekeepers use a three-state mode and have no resources.
              if (vendor.autoProvisions) {
                const mode = vendor.ambientMode ?? 'optional'
                const options: { value: AmbientGatekeeperMode; label: string; hint: string }[] = [
                  { value: 'disabled', label: '已禁用', hint: '对所有人关闭' },
                  { value: 'optional', label: '可选', hint: '用户可自行添加' },
                  { value: 'enabled', label: '已启用', hint: '自动对所有人开启' },
                ]
                return (
                  <div key={vendor.vendorId}>
                    <div className="flex items-center gap-3 mb-2 px-3 py-2 rounded-lg bg-kumo-tint/50">
                      {vendor.logo && (
                        <img
                          src={vendor.logo.url}
                          alt=""
                          className={`w-5 h-5 object-contain transition-[filter,opacity] ${mode === 'disabled' ? 'grayscale opacity-40' : ''}`}
                        />
                      )}
                      <h3 className={`flex-1 text-sm font-semibold ${mode === 'disabled' ? 'text-kumo-subtle' : 'text-kumo-default'}`}>
                        {vendor.displayName}
                      </h3>
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-kumo-tint text-kumo-subtle border border-kumo-line">
                        自动配置
                      </span>
                    </div>
                    <div className="flex gap-2 px-3 py-1">
                      {options.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          disabled={resourceBusy.has(gkKey)}
                          onClick={() => handleGatekeeperMode(vendor.vendorId, opt.value)}
                          className={`flex-1 rounded-lg border px-3 py-2 text-left transition-colors disabled:opacity-50 ${
                            mode === opt.value
                              ? 'border-kumo-brand bg-kumo-brand/10'
                              : 'border-kumo-line hover:bg-kumo-tint'
                          }`}
                        >
                          <span className="block text-sm font-medium text-kumo-default">{opt.label}</span>
                          <span className="block text-xs text-kumo-subtle mt-0.5">{opt.hint}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )
              }

              return (
              <div key={vendor.vendorId}>
                {/* The whole header row is a toggle target; the Switch stops propagation so it
                    doesn't double-fire. */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => !resourceBusy.has(gkKey) && handleGatekeeperToggle(vendor.vendorId, !vendor.enabled)}
                  onKeyDown={(e) => {
                    if (e.currentTarget !== e.target) return
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      if (!resourceBusy.has(gkKey)) handleGatekeeperToggle(vendor.vendorId, !vendor.enabled)
                    }
                  }}
                  className="flex cursor-pointer items-center gap-3 mb-2 px-3 py-2 rounded-lg bg-kumo-tint/50 hover:bg-kumo-tint transition-colors"
                >
                  {vendor.logo && (
                    <img
                      src={vendor.logo.url}
                      alt=""
                      className={`w-5 h-5 object-contain transition-[filter,opacity] ${vendor.enabled ? '' : 'grayscale opacity-40'}`}
                    />
                  )}
                  <h3 className={`flex-1 text-sm font-semibold ${vendor.enabled ? 'text-kumo-default' : 'text-kumo-subtle'}`}>
                    {vendor.displayName}
                    {!vendor.enabled && (
                      <span className="ml-2 text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-kumo-tint text-kumo-subtle border border-kumo-line">
                        已禁用
                      </span>
                    )}
                  </h3>
                  <span className="text-xs text-kumo-subtle">
                    {vendor.enabled ? '已启用' : '关闭'}
                  </span>
                  <span onClick={(e) => e.stopPropagation()}>
                    <Switch
                      checked={vendor.enabled}
                      disabled={resourceBusy.has(gkKey)}
                      onCheckedChange={(enabled) => handleGatekeeperToggle(vendor.vendorId, enabled)}
                    />
                  </span>
                </div>
                {/* Resources are hidden while the gatekeeper is disabled — they can't be used
                    until it's re-enabled. */}
                {vendor.enabled ? (
                  <div className="space-y-1">
                    {vendor.resources.map((resource) => {
                      const key = resourceKey(vendor.vendorId, (resource.resourceTypeId ?? resource.urlPattern))
                      return (
                        <div
                          key={(resource.resourceTypeId ?? resource.urlPattern)}
                          role="button"
                          tabIndex={0}
                          onClick={() => !resourceBusy.has(key) && handleResourceToggle(vendor.vendorId, (resource.resourceTypeId ?? resource.urlPattern), !resource.enabled)}
                          onKeyDown={(e) => {
                            if (e.currentTarget !== e.target) return
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault()
                              if (!resourceBusy.has(key)) handleResourceToggle(vendor.vendorId, (resource.resourceTypeId ?? resource.urlPattern), !resource.enabled)
                            }
                          }}
                          className="flex cursor-pointer items-center gap-4 px-3 py-2.5 rounded-lg hover:bg-kumo-tint transition-colors"
                        >
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-kumo-default truncate">
                              {resource.title}
                            </p>
                            <p className="text-xs text-kumo-subtle mt-0.5">{resource.description}</p>
                          </div>
                          <span onClick={(e) => e.stopPropagation()}>
                            <Switch
                              checked={resource.enabled}
                              disabled={resourceBusy.has(key)}
                              onCheckedChange={(enabled) =>
                                handleResourceToggle(vendor.vendorId, (resource.resourceTypeId ?? resource.urlPattern), enabled)
                              }
                            />
                          </span>
                        </div>
                      )
                    })}
                  </div>
                ) : vendor.resources.length > 0 && (
                  <p className="text-xs text-kumo-subtle px-3 py-1">
                    {vendor.resources.length} 资源{vendor.resources.length === 1 ? '' : 's'} 禁用时隐藏。
                  </p>
                )}
              </div>
            )})}
          </div>
        </div>
      )}
    </div>
  )
}
