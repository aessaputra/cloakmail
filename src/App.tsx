import { useEffect, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react'
import {
  ActionIcon, Alert, Anchor, AppShell, Badge, Box, Burger, Button, Card, Center, Code, Container, CopyButton,
  Divider, Group, Loader, NavLink, PasswordInput, ScrollArea, SimpleGrid, Skeleton, Stack, Text, TextInput,
  ThemeIcon, Title, Tooltip, VisuallyHidden,
} from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { IconCheck, IconCopy, IconHome2, IconKey, IconLock, IconLogout, IconSettings, IconShieldLock } from '@tabler/icons-react'
import { authClient } from './auth-client'
import { call, isAddySettingsResponse, isOidcSettingsResponse, isOidcStatusResponse } from './api'

type Page = 'home' | 'settings'
const readPage = (fallback: Page = 'home'): Page => {
  const hash = window.location.hash
  if (hash === '#settings') return 'settings'
  if (hash === '#home' || hash === '') return 'home'
  return fallback
}
type FieldErrors = {
  currentPassword?: string; newPassword?: string; confirmPassword?: string
  addyKey?: string; issuer?: string; clientId?: string; clientSecret?: string
}
const addyTitle = <><span translate="no">Addy.io</span>{' '}Key</>
const loadSettingsError = 'Could not load settings. Reload the page.'
const discardChangesPrompt = 'Discard unsaved changes?'

function SkipLink() {
  return (
    <a href="#main-content" className="skip-link" onClick={(event) => {
      const main = document.getElementById('main-content')
      if (!main) return
      event.preventDefault()
      main.focus()
    }}>Skip to main content</a>
  )
}

function Login() {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState<'password' | 'oidc' | null>(null)
  const [oidcStatus, setOidcStatus] = useState<'loading' | 'enabled' | 'disabled' | 'error'>('loading')
  const passwordRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let active = true
    void call('/api/oidc/status').then((settings) => {
      if (!active) return
      if (isOidcStatusResponse(settings)) setOidcStatus(settings.configured ? 'enabled' : 'disabled')
      else setOidcStatus('error')
    }).catch(() => { if (active) setOidcStatus('error') })
    return () => { active = false }
  }, [])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    setPending('password')
    try {
      await call('/api/login', { method: 'POST', body: JSON.stringify({ password }) })
      window.location.assign('/')
    } catch {
      setError('Sign-in failed. Check your password and try again.')
      passwordRef.current?.focus()
    } finally {
      setPending(null)
    }
  }

  const oidc = async () => {
    setPending('oidc')
    setError('')
    try {
      const result = await authClient.signIn.sso({ providerId: 'oidc-provider', callbackURL: '/' })
      if (result.error || !result.data?.url) {
        setError('OIDC sign-in failed. Try again or use your password.')
        return
      }
      window.location.assign(result.data.url)
    } catch {
      setError('OIDC sign-in failed. Try again or use your password.')
    } finally {
      setPending(null)
    }
  }

  return (
    <>
      <SkipLink />
      <main id="main-content" tabIndex={-1}>
        <Container size={440} my="15vh">
          <Stack gap="lg">
            <div><Text c="blue" fw={700} size="sm" translate="no">CLOAKMAIL</Text><Title order={1} mt="xs">Sign In</Title><Text c="dimmed" mt="xs">Admin access only.</Text></div>
            <Card withBorder radius="lg" padding="xl">
              <form onSubmit={submit}>
                <Stack>
                  {error && <Alert color="red" role="alert">{error}</Alert>}
                  {oidcStatus === 'error' && <Alert color="red" role="alert">OIDC unavailable. Use your password or try again later.</Alert>}
                  <PasswordInput label="Admin password" name="password" autoComplete="current-password" ref={passwordRef} value={password} onChange={(e) => setPassword(e.currentTarget.value)} required />
                  <Button type="submit" loading={pending === 'password'} disabled={pending === 'oidc'} fullWidth mt="xs">Sign In with Password</Button>
                  {oidcStatus === 'enabled' && <>
                    <Divider label="or" labelPosition="center" />
                    <Button type="button" variant="light" onClick={oidc} loading={pending === 'oidc'} disabled={pending === 'password'} fullWidth>Continue with OIDC</Button>
                  </>}
                </Stack>
              </form>
            </Card>
          </Stack>
        </Container>
      </main>
    </>
  )
}

const dirtyForms = new Set<symbol>()
const hasUnsavedChanges = () => dirtyForms.size > 0

function useUnsavedChanges(dirty: boolean) {
  const id = useRef(Symbol())
  useEffect(() => {
    const currentId = id.current
    if (!dirty) {
      dirtyForms.delete(currentId)
      return
    }
    dirtyForms.add(currentId)
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => {
      dirtyForms.delete(currentId)
      window.removeEventListener('beforeunload', warn)
    }
  }, [dirty])
}

function SettingsCard({ icon, color, title, description, badge, children }: {
  icon: ReactNode; color: string; title: ReactNode; description: string; badge?: ReactNode; children: ReactNode
}) {
  return (
    <Card withBorder radius="lg" padding="lg" shadow="xs">
      <Card.Section withBorder inheritPadding py="sm">
        <Group justify="space-between" align="flex-start" wrap="wrap" gap="sm">
          <Group gap="sm" align="flex-start" wrap="nowrap" style={{ minWidth: 0 }}>
            <ThemeIcon variant="light" color={color} size={40} radius="md" aria-hidden="true">{icon}</ThemeIcon>
            <div style={{ minWidth: 0 }}>
              <Title order={3} size="h4">{title}</Title>
              <Text size="sm" c="dimmed">{description}</Text>
            </div>
          </Group>
          {badge}
        </Group>
      </Card.Section>
      <Box mt="md">{children}</Box>
    </Card>
  )
}

function StatusBadge({ configured }: { configured: boolean }) {
  return <Badge color={configured ? 'teal' : 'gray'} variant="light" size="sm" style={{ flexShrink: 0 }}>{configured ? 'Configured' : 'Not configured'}</Badge>
}

function PasswordCard() {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const currentPasswordRef = useRef<HTMLInputElement>(null)
  const newPasswordRef = useRef<HTMLInputElement>(null)
  const confirmPasswordRef = useRef<HTMLInputElement>(null)
  useUnsavedChanges(Boolean(currentPassword || newPassword || confirmPassword))

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const issues: FieldErrors = {}
    if (!currentPassword) issues.currentPassword = 'Required.'
    if (newPassword.length < 12) issues.newPassword = 'Minimum 12 characters.'
    if (newPassword !== confirmPassword) issues.confirmPassword = 'Passwords do not match.'
    setError(''); setNotice(''); setFieldErrors(issues)
    if (issues.currentPassword || issues.newPassword || issues.confirmPassword) {
      const first = issues.currentPassword ? currentPasswordRef : issues.newPassword ? newPasswordRef : confirmPasswordRef
      first.current?.focus()
      return
    }
    setBusy(true)
    void (async () => {
      try {
        const result = await authClient.changePassword({ currentPassword, newPassword, revokeOtherSessions: true })
        if (result.error) {
          setFieldErrors({ currentPassword: 'Incorrect password.' })
          currentPasswordRef.current?.focus()
          return
        }
        setCurrentPassword(''); setNewPassword(''); setConfirmPassword('')
        setNotice('Password updated.')
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Request failed')
      } finally {
        setBusy(false)
      }
    })()
  }

  return (
    <SettingsCard icon={<IconLock size={22} />} color="blue" title="Password" description="Minimum 12 characters.">
      <form onSubmit={submit} noValidate>
        <Stack>
          {error && <Alert color="red" role="alert">{error}</Alert>}
          {notice && <Alert color="green" role="status">{notice}</Alert>}
          <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="md">
            <PasswordInput label="Current password" name="currentPassword" autoComplete="current-password" required ref={currentPasswordRef} error={fieldErrors.currentPassword} value={currentPassword} onChange={(e) => setCurrentPassword(e.currentTarget.value)} />
            <PasswordInput label="New password" name="newPassword" autoComplete="new-password" required ref={newPasswordRef} error={fieldErrors.newPassword} value={newPassword} onChange={(e) => setNewPassword(e.currentTarget.value)} />
            <PasswordInput label="Confirm new password" name="confirmPassword" autoComplete="new-password" required ref={confirmPasswordRef} error={fieldErrors.confirmPassword} value={confirmPassword} onChange={(e) => setConfirmPassword(e.currentTarget.value)} />
          </SimpleGrid>
          <Button type="submit" loading={busy} disabled={busy} w="fit-content">Update Password</Button>
        </Stack>
      </form>
    </SettingsCard>
  )
}

function AddyCard() {
  const [configured, setConfigured] = useState(false)
  const [loading, setLoading] = useState(true)
  const [addyKey, setAddyKey] = useState('')
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState<'save' | 'test' | 'remove' | null>(null)
  const addyKeyRef = useRef<HTMLInputElement>(null)
  useUnsavedChanges(Boolean(addyKey))

  useEffect(() => {
    const controller = new AbortController()
    void call('/api/settings/addy', { signal: controller.signal })
      .then((value) => { if (isAddySettingsResponse(value)) setConfigured(value.configured); else setError(loadSettingsError) })
      .catch(() => { if (!controller.signal.aborted) setError(loadSettingsError) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [])

  const run = async (action: 'save' | 'test' | 'remove', task: () => Promise<void>) => {
    setError(''); setNotice(''); setBusy(action)
    try { await task() } catch (e) { setError(e instanceof Error ? e.message : 'Request failed') }
    finally { setBusy(null) }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!addyKey.trim()) {
      setFieldErrors({ addyKey: 'Required.' })
      addyKeyRef.current?.focus()
      return
    }
    setFieldErrors({})
    void run('save', async () => {
      await call('/api/settings/addy', { method: 'PUT', body: JSON.stringify({ apiKey: addyKey }) })
      setAddyKey(''); setConfigured(true); setNotice('Key saved.')
    })
  }

  if (loading) return <SettingsCard icon={<IconKey size={22} />} color="teal" title={addyTitle} description="Validated before saving."><Stack role="status" aria-busy="true"><VisuallyHidden>Loading Addy.io settings…</VisuallyHidden><Skeleton height={58} radius="sm" /><Skeleton height={36} width="50%" radius="sm" /></Stack></SettingsCard>

  return (
    <SettingsCard icon={<IconKey size={22} />} color="teal" title={addyTitle} description="Validated before saving." badge={<StatusBadge configured={configured} />}>
      <form onSubmit={submit} noValidate>
        <Stack>
          {error && <Alert color="red" role="alert">{error}</Alert>}
          {notice && <Alert color="green" role="status">{notice}</Alert>}
          <PasswordInput label="API key" name="apiKey" autoComplete="off" spellCheck={false} required ref={addyKeyRef} error={fieldErrors.addyKey} value={addyKey} onChange={(e) => setAddyKey(e.currentTarget.value)} placeholder={configured ? 'New key…' : 'API key…'} />
          <Group>
            <Button type="submit" loading={busy === 'save'} disabled={busy !== null}>Save Key</Button>
            {configured && <Button type="button" variant="default" loading={busy === 'test'} disabled={busy !== null} onClick={() => void run('test', async () => { await call('/api/settings/addy/test', { method: 'POST' }); setNotice('Key is valid.') })}>Test Key</Button>}
            {configured && <Button type="button" color="red" variant="light" loading={busy === 'remove'} disabled={busy !== null} onClick={() => { if (window.confirm('Remove saved key? Aliases will stop working.')) void run('remove', async () => { await call('/api/settings/addy', { method: 'DELETE' }); setConfigured(false); setNotice('Key removed.') }) }}>Remove Key</Button>}
          </Group>
        </Stack>
      </form>
    </SettingsCard>
  )
}

function OidcCard() {
  const [configured, setConfigured] = useState(false)
  const [loading, setLoading] = useState(true)
  const [issuer, setIssuer] = useState('')
  const [clientId, setClientId] = useState('')
  const [callbackUrl, setCallbackUrl] = useState('')
  const [baseline, setBaseline] = useState({ issuer: '', clientId: '' })
  const [oidcSecret, setOidcSecret] = useState('')
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const issuerRef = useRef<HTMLInputElement>(null)
  const clientIdRef = useRef<HTMLInputElement>(null)
  const clientSecretRef = useRef<HTMLInputElement>(null)
  useUnsavedChanges(Boolean(oidcSecret) || issuer !== baseline.issuer || clientId !== baseline.clientId)

  useEffect(() => {
    const controller = new AbortController()
    void call('/api/settings/oidc', { signal: controller.signal })
      .then((value) => {
        if (!isOidcSettingsResponse(value)) { setError(loadSettingsError); return }
        setConfigured(value.configured)
        setIssuer(value.issuer)
        setClientId(value.clientId ?? '')
        setCallbackUrl(value.callbackUrl)
        setBaseline({ issuer: value.issuer, clientId: value.clientId ?? '' })
      })
      .catch(() => { if (!controller.signal.aborted) setError(loadSettingsError) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const issues: FieldErrors = {}
    if (!issuer.trim()) issues.issuer = 'Required.'
    else {
      try { if (new URL(issuer).protocol !== 'https:') issues.issuer = 'Must use HTTPS.' }
      catch { issues.issuer = 'Invalid URL.' }
    }
    if (!clientId.trim()) issues.clientId = 'Required.'
    if (!oidcSecret.trim()) issues.clientSecret = 'Required.'
    setError(''); setNotice(''); setFieldErrors(issues)
    if (issues.issuer || issues.clientId || issues.clientSecret) {
      const first = issues.issuer ? issuerRef : issues.clientId ? clientIdRef : clientSecretRef
      first.current?.focus()
      return
    }
    setBusy(true)
    void (async () => {
      try {
        const result = await call('/api/settings/oidc', { method: 'PUT', body: JSON.stringify({ issuer, clientId, clientSecret: oidcSecret }) })
        setOidcSecret(''); setConfigured(true); setCallbackUrl(result.callbackUrl)
        setBaseline({ issuer, clientId })
        setNotice('OIDC saved.')
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Request failed')
      } finally {
        setBusy(false)
      }
    })()
  }

  if (loading) return <SettingsCard icon={<IconShieldLock size={22} />} color="indigo" title="OIDC" description="Pinned to the admin email."><Stack role="status" aria-busy="true"><VisuallyHidden>Loading OIDC settings…</VisuallyHidden><Skeleton height={82} radius="sm" /><Skeleton height={58} radius="sm" /><Skeleton height={58} radius="sm" /><Skeleton height={58} radius="sm" /><Skeleton height={36} width="40%" radius="sm" /></Stack></SettingsCard>

  return (
    <SettingsCard icon={<IconShieldLock size={22} />} color="indigo" title="OIDC" description="Pinned to the admin email." badge={<StatusBadge configured={configured} />}>
      <form onSubmit={submit} noValidate>
        <Stack>
          {error && <Alert color="red" role="alert">{error}</Alert>}
          {notice && <Alert color="green" role="status">{notice}</Alert>}
          <TextInput label="Issuer URL" name="issuer" type="url" inputMode="url" autoComplete="off" spellCheck={false} required disabled={configured} ref={issuerRef} error={fieldErrors.issuer} placeholder="https://id.example.com…" value={issuer} onChange={(e) => setIssuer(e.currentTarget.value)} />
          <TextInput label="Client ID" name="clientId" autoComplete="off" spellCheck={false} required disabled={configured} ref={clientIdRef} error={fieldErrors.clientId} value={clientId} onChange={(e) => setClientId(e.currentTarget.value)} />
          <PasswordInput label="Client secret" name="clientSecret" autoComplete="off" spellCheck={false} required ref={clientSecretRef} error={fieldErrors.clientSecret} value={oidcSecret} onChange={(e) => setOidcSecret(e.currentTarget.value)} />
          <Button type="submit" loading={busy} disabled={busy} w="fit-content">Save OIDC</Button>
          {callbackUrl && (
            <Stack gap={4}>
              <Group justify="space-between" gap="xs" wrap="nowrap">
                <Text size="sm" fw={500}>Callback URL</Text>
                <CopyButton value={callbackUrl} timeout={2000}>
                  {({ copied, copy }) => (
                    <Tooltip label={copied ? 'Copied' : 'Copy'} withArrow>
                      <ActionIcon size="sm" color={copied ? 'teal' : 'gray'} variant="subtle" onClick={copy} aria-label={copied ? 'Copied' : 'Copy callback URL'}>
                        {copied ? <IconCheck size={16} aria-hidden="true" /> : <IconCopy size={16} aria-hidden="true" />}
                        <VisuallyHidden aria-live="polite">{copied ? 'Copied' : ''}</VisuallyHidden>
                      </ActionIcon>
                    </Tooltip>
                  )}
                </CopyButton>
              </Group>
              <Code style={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}>{callbackUrl}</Code>
              <Text size="xs" c="dimmed">Register this exact URL with your identity provider.</Text>
            </Stack>
          )}
        </Stack>
      </form>
    </SettingsCard>
  )
}

function SettingsPage() {
  return (
    <Container size={880} px={0}>
      <Stack gap="xl">
        <Stack gap={4}>
          <Title order={1}>Settings</Title>
          <Text c="dimmed">Account and integrations.</Text>
        </Stack>
        <section aria-labelledby="account-heading">
          <Stack gap="md">
            <Title id="account-heading" order={2} size="sm" tt="uppercase" c="dimmed" fw={600}>Account</Title>
            <PasswordCard />
          </Stack>
        </section>
        <section aria-labelledby="services-heading">
          <Stack gap="md">
            <Title id="services-heading" order={2} size="sm" tt="uppercase" c="dimmed" fw={600}>Connected Services</Title>
            <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg" style={{ alignItems: 'start' }}>
              <AddyCard />
              <OidcCard />
            </SimpleGrid>
          </Stack>
        </section>
      </Stack>
    </Container>
  )
}

function App() {
  const { data: session, isPending } = authClient.useSession()
  const [page, setPage] = useState<Page>(readPage)
  const [opened, { toggle, close }] = useDisclosure()
  const currentPage = useRef<Page>(page)
  const allowedHashNavigation = useRef(false)

  useEffect(() => {
    const sync = () => {
      const next = readPage(currentPage.current)
      if (next === currentPage.current) {
        allowedHashNavigation.current = false
        return
      }
      const allowed = allowedHashNavigation.current
      allowedHashNavigation.current = false
      if (!allowed && hasUnsavedChanges() && !window.confirm(discardChangesPrompt)) {
        window.history.replaceState(null, '', `#${currentPage.current}`)
        return
      }
      currentPage.current = next
      setPage(next)
    }
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])

  const allowRoute = (target: Page, event: MouseEvent<HTMLElement>) => {
    if (target === page) {
      allowedHashNavigation.current = window.location.hash !== `#${target}`
      return true
    }
    if (!hasUnsavedChanges() || window.confirm(discardChangesPrompt)) {
      allowedHashNavigation.current = true
      return true
    }
    event.preventDefault()
    return false
  }

  if (isPending) return <Center mih="100dvh" role="status"><Loader size="sm" aria-hidden="true" /><VisuallyHidden>Loading…</VisuallyHidden></Center>
  if (!session) return <Login />
  return (
    <>
      <SkipLink />
      <AppShell
        header={{ height: 56 }}
        navbar={{ width: 260, breakpoint: 'sm', collapsed: { mobile: !opened } }}
        padding={{ base: 'md', sm: 'xl' }}
      >
        <AppShell.Header>
          <Group h="100%" px="md" gap="sm">
            <Burger opened={opened} onClick={toggle} hiddenFrom="sm" size="sm" aria-label="Toggle navigation" aria-expanded={opened} aria-controls="main-navigation" />
            <Anchor href="#home" underline="never" fw={800} c="blue" translate="no" onClick={(event) => { if (allowRoute('home', event)) close() }}>Cloakmail</Anchor>
          </Group>
        </AppShell.Header>
        <AppShell.Navbar id="main-navigation" p="md" component="nav" aria-label="Main navigation">
          <AppShell.Section grow component={ScrollArea}>
            <Stack gap={4}>
              <NavLink color="blue" href="#home" label="Home" description="Alias dashboard" leftSection={<IconHome2 size={18} aria-hidden="true" />} active={page === 'home'} aria-current={page === 'home' ? 'page' : undefined} variant="light" onClick={(event) => { if (allowRoute('home', event)) close() }} />
              <NavLink color="blue" href="#settings" label="Settings" description="Account and integrations" leftSection={<IconSettings size={18} aria-hidden="true" />} active={page === 'settings'} aria-current={page === 'settings' ? 'page' : undefined} variant="light" onClick={(event) => { if (allowRoute('settings', event)) close() }} />
            </Stack>
          </AppShell.Section>
          <AppShell.Section>
            <Divider mb="sm" />
            <Stack gap={4}>
              <Text size="xs" c="dimmed" truncate>{session.user.email}</Text>
              <NavLink component="button" color="red" variant="subtle" label="Sign Out" leftSection={<IconLogout size={18} aria-hidden="true" />} onClick={() => { if (hasUnsavedChanges() && !window.confirm(discardChangesPrompt)) return; void authClient.signOut() }} />
            </Stack>
          </AppShell.Section>
        </AppShell.Navbar>
        <AppShell.Main id="main-content" tabIndex={-1}>
          {page === 'settings' ? <SettingsPage /> : <Container size={720} px={0}><Stack gap="md"><Title order={1} translate="no">Cloakmail</Title><Text c="dimmed">Connect <span translate="no">Addy.io</span> in Settings.</Text><Button component="a" href="#settings" variant="light" w="fit-content" onClick={(event) => { if (allowRoute('settings', event)) close() }}>Open Settings</Button></Stack></Container>}
        </AppShell.Main>
      </AppShell>
    </>
  )
}

export default App
