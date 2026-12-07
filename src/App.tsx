import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  Alert, Anchor, AppShell, Badge, Button, Burger, Card, Center, Container, Divider, Group,
  Loader, NavLink, PasswordInput, SimpleGrid, Stack, Text, TextInput, ThemeIcon, Title,
} from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { IconHome2, IconKey, IconLock, IconLogout, IconSettings, IconShieldLock } from '@tabler/icons-react'
import { authClient } from './auth-client'
import { call, isAddySettingsResponse, isOidcSettingsResponse, isOidcStatusResponse } from './api'

type Page = 'home' | 'settings'
const readPage = (): Page => (window.location.hash === '#settings' ? 'settings' : 'home')
type FieldErrors = {
  currentPassword?: string; newPassword?: string; confirmPassword?: string
  addyKey?: string; issuer?: string; clientId?: string; clientSecret?: string
}

function Login() {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [oidcStatus, setOidcStatus] = useState<'loading' | 'enabled' | 'disabled' | 'error'>('loading')

  useEffect(() => {
    let active = true
    void call('/api/settings/oidc').then((settings) => {
      if (!active) return
      if (isOidcStatusResponse(settings)) setOidcStatus(settings.configured ? 'enabled' : 'disabled')
      else setOidcStatus('error')
    }).catch(() => { if (active) setOidcStatus('error') })
    return () => { active = false }
  }, [])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      await call('/api/login', { method: 'POST', body: JSON.stringify({ password }) })
      window.location.assign('/')
    } catch {
      setError('Sign-in failed. Check your password and try again.')
    } finally {
      setBusy(false)
    }
  }

  const oidc = async () => {
    setBusy(true)
    setError('')
    try {
      const result = await authClient.signIn.sso({ providerId: 'oidc-provider', callbackURL: '/' })
      if (result.error || !result.data?.url) {
        setError('OIDC sign-in is not configured or could not start.')
        return
      }
      window.location.assign(result.data.url)
    } catch {
      setError('OIDC sign-in could not start. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Container size={440} my="15vh">
      <Stack gap="lg">
        <div><Text c="blue" fw={700} size="sm">CLOAKMAIL</Text><Title order={1} mt="xs">Welcome back</Title><Text c="dimmed" mt="xs">Sign in to manage your aliases.</Text></div>
        <Card withBorder radius="lg" padding="xl">
          <form onSubmit={submit}>
            <Stack>
              {error && <Alert color="red" role="alert">{error}</Alert>}
              {oidcStatus === 'error' && <Alert color="red" role="alert">OIDC sign-in is temporarily unavailable.</Alert>}
              <PasswordInput label="Admin password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.currentTarget.value)} required />
              <Button type="submit" loading={busy} fullWidth mt="xs">Sign in with password</Button>
              {oidcStatus === 'enabled' && <>
                <Divider label="or" labelPosition="center" />
                <Button variant="light" onClick={oidc} loading={busy} fullWidth>Continue with OIDC</Button>
              </>}
            </Stack>
          </form>
        </Card>
        <Text size="sm" c="dimmed" ta="center">Private access for the Cloakmail administrator.</Text>
      </Stack>
    </Container>
  )
}

function useUnsavedChanges(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
}

function SettingsCard({ icon, color, title, description, badge, children }: {
  icon: ReactNode; color: string; title: string; description: string; badge?: ReactNode; children: ReactNode
}) {
  return (
    <Card withBorder radius="lg" padding="lg" shadow="xs">
      <Group justify="space-between" align="flex-start" wrap="nowrap" gap="sm" mb="md">
        <Group gap="sm" align="flex-start" wrap="nowrap" style={{ minWidth: 0 }}>
          <ThemeIcon variant="light" color={color} size={40} radius="md" aria-hidden="true">{icon}</ThemeIcon>
          <div style={{ minWidth: 0 }}>
            <Title order={3} size="h4">{title}</Title>
            <Text size="sm" c="dimmed">{description}</Text>
          </div>
        </Group>
        {badge}
      </Group>
      {children}
    </Card>
  )
}

function StatusBadge({ configured }: { configured: boolean }) {
  return <Badge color={configured ? 'teal' : 'gray'} variant="light" size="sm">{configured ? 'Configured' : 'Not configured'}</Badge>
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
    if (!currentPassword) issues.currentPassword = 'Enter your current password.'
    if (newPassword.length < 12) issues.newPassword = 'Use at least 12 characters.'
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
          setFieldErrors({ currentPassword: 'Current password is incorrect.' })
          currentPasswordRef.current?.focus()
          return
        }
        setCurrentPassword(''); setNewPassword(''); setConfirmPassword('')
        setNotice('Password updated; other sessions were revoked.')
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Request failed')
      } finally {
        setBusy(false)
      }
    })()
  }

  return (
    <SettingsCard icon={<IconLock size={22} />} color="blue" title="Admin Password" description="Choose a password with at least 12 characters.">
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
      .then((value) => { if (isAddySettingsResponse(value)) setConfigured(value.configured); else setError('Settings response was invalid') })
      .catch((e) => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Settings could not be loaded') })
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
      setFieldErrors({ addyKey: 'Enter an API key.' })
      addyKeyRef.current?.focus()
      return
    }
    setFieldErrors({})
    void run('save', async () => {
      await call('/api/settings/addy', { method: 'PUT', body: JSON.stringify({ apiKey: addyKey }) })
      setAddyKey(''); setConfigured(true); setNotice('Addy.io API key saved.')
    })
  }

  if (loading) return <SettingsCard icon={<IconKey size={22} />} color="teal" title="Addy.io API Key" description="Validate a key before saving. It is never returned to the browser."><Center mih={120} role="status" aria-busy="true"><Loader size="sm" aria-label="Loading Addy.io settings…" /></Center></SettingsCard>

  return (
    <SettingsCard icon={<IconKey size={22} />} color="teal" title="Addy.io API Key" description="Validate a key before saving. It is never returned to the browser." badge={<StatusBadge configured={configured} />}>
      <form onSubmit={submit} noValidate>
        <Stack>
          {error && <Alert color="red" role="alert">{error}</Alert>}
          {notice && <Alert color="green" role="status">{notice}</Alert>}
          <PasswordInput label="API key" name="apiKey" autoComplete="off" spellCheck={false} required ref={addyKeyRef} error={fieldErrors.addyKey} value={addyKey} onChange={(e) => setAddyKey(e.currentTarget.value)} placeholder={configured ? 'Enter a new key to replace it…' : 'Paste API key…'} />
          <Group>
            <Button type="submit" loading={busy === 'save'} disabled={busy !== null}>Validate and Save</Button>
            {configured && <Button type="button" variant="default" loading={busy === 'test'} disabled={busy !== null} onClick={() => void run('test', async () => { await call('/api/settings/addy/test', { method: 'POST' }); setNotice('Saved Addy.io API key is valid.') })}>Test Saved Key</Button>}
            {configured && <Button type="button" color="red" variant="light" loading={busy === 'remove'} disabled={busy !== null} onClick={() => { if (window.confirm('Remove the saved Addy.io API key? Aliases will stop working until a new key is saved.')) void run('remove', async () => { await call('/api/settings/addy', { method: 'DELETE' }); setConfigured(false); setNotice('Addy.io API key removed.') }) }}>Remove API Key</Button>}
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
        if (!isOidcSettingsResponse(value)) { setError('Settings response was invalid'); return }
        setConfigured(value.configured)
        setIssuer(value.issuer)
        setClientId(value.clientId ?? '')
        setCallbackUrl(value.callbackUrl ?? '')
        setBaseline({ issuer: value.issuer, clientId: value.clientId ?? '' })
      })
      .catch((e) => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Settings could not be loaded') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const issues: FieldErrors = {}
    if (!issuer.trim()) issues.issuer = 'Enter the issuer URL.'
    else {
      try { if (new URL(issuer).protocol !== 'https:') issues.issuer = 'Issuer must use HTTPS.' }
      catch { issues.issuer = 'Enter a valid URL.' }
    }
    if (!clientId.trim()) issues.clientId = 'Enter the client ID.'
    if (!oidcSecret.trim()) issues.clientSecret = 'Enter the client secret.'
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
        setNotice('OIDC configuration saved.')
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Request failed')
      } finally {
        setBusy(false)
      }
    })()
  }

  if (loading) return <SettingsCard icon={<IconShieldLock size={22} />} color="indigo" title="OIDC Provider" description="Only the configured issuer and subject can sign in."><Center mih={120} role="status" aria-busy="true"><Loader size="sm" aria-label="Loading OIDC settings…" /></Center></SettingsCard>

  return (
    <SettingsCard icon={<IconShieldLock size={22} />} color="indigo" title="OIDC Provider" description="Only the configured issuer and subject can sign in." badge={<StatusBadge configured={configured} />}>
      <form onSubmit={submit} noValidate>
        <Stack>
          {error && <Alert color="red" role="alert">{error}</Alert>}
          {notice && <Alert color="green" role="status">{notice}</Alert>}
          <TextInput label="Issuer URL" name="issuer" type="url" inputMode="url" autoComplete="off" spellCheck={false} required ref={issuerRef} error={fieldErrors.issuer} placeholder="https://id.example.com…" value={issuer} onChange={(e) => setIssuer(e.currentTarget.value)} />
          <TextInput label="Client ID" name="clientId" autoComplete="off" spellCheck={false} required ref={clientIdRef} error={fieldErrors.clientId} value={clientId} onChange={(e) => setClientId(e.currentTarget.value)} />
          <PasswordInput label="Client secret" name="clientSecret" autoComplete="off" spellCheck={false} required ref={clientSecretRef} error={fieldErrors.clientSecret} value={oidcSecret} onChange={(e) => setOidcSecret(e.currentTarget.value)} />
          <Button type="submit" loading={busy} disabled={busy}>Save OIDC Configuration</Button>
          {configured && <Text size="sm" style={{ wordBreak: 'break-all' }}>Register this callback URL with your OIDC provider: <Anchor href={callbackUrl}>{callbackUrl}</Anchor></Text>}
        </Stack>
      </form>
    </SettingsCard>
  )
}

function SettingsPage() {
  return (
    <Stack maw={880} mx="auto" gap="xl">
      <div><Title order={1}>Settings</Title><Text c="dimmed" mt="xs">Manage your identity and connected services.</Text></div>
      <Stack gap="md">
        <Title order={2} size="sm" tt="uppercase" c="dimmed" fw={600}>Account</Title>
        <PasswordCard />
      </Stack>
      <Stack gap="md">
        <Title order={2} size="sm" tt="uppercase" c="dimmed" fw={600}>Connected services</Title>
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md" style={{ alignItems: 'start' }}>
          <AddyCard />
          <OidcCard />
        </SimpleGrid>
      </Stack>
    </Stack>
  )
}

function App() {
  const { data: session, isPending } = authClient.useSession()
  const [page, setPage] = useState<Page>(readPage)
  const [opened, { toggle, close }] = useDisclosure()

  useEffect(() => {
    const sync = () => setPage(readPage())
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])

  if (isPending) return <Center mih="100dvh"><Loader size="sm" aria-label="Loading…" /></Center>
  if (!session) return <Login />
  return (
    <>
      <a href="#main-content" className="skip-link">Skip to main content</a>
      <AppShell
        header={{ height: 56 }}
        navbar={{ width: 240, breakpoint: 'sm', collapsed: { mobile: !opened } }}
        padding={{ base: 'md', sm: 'xl' }}
      >
        <AppShell.Header>
          <Group h="100%" px="md">
            <Burger opened={opened} onClick={toggle} hiddenFrom="sm" size="sm" aria-label="Toggle navigation" />
            <Anchor href="#home" underline="never" fw={800} c="blue" onClick={close}>Cloakmail</Anchor>
          </Group>
        </AppShell.Header>
        <AppShell.Navbar p="sm">
          <AppShell.Section grow>
            <NavLink href="#home" label="Home" leftSection={<IconHome2 size={18} aria-hidden="true" />} active={page === 'home'} aria-current={page === 'home' ? 'page' : undefined} variant="light" onClick={close} />
            <NavLink href="#settings" label="Settings" leftSection={<IconSettings size={18} aria-hidden="true" />} active={page === 'settings'} aria-current={page === 'settings' ? 'page' : undefined} variant="light" onClick={close} />
          </AppShell.Section>
          <AppShell.Section>
            <Divider mb="xs" />
            <NavLink label="Sign out" leftSection={<IconLogout size={18} aria-hidden="true" />} onClick={() => void authClient.signOut()} />
          </AppShell.Section>
        </AppShell.Navbar>
        <AppShell.Main id="main-content" tabIndex={-1}>
          {page === 'settings' ? <SettingsPage /> : <Stack maw={720} mx="auto"><Title order={1}>Cloakmail</Title><Text c="dimmed">Alias dashboard is ready for your Addy.io integration.</Text><Button component="a" href="#settings" variant="light" w="fit-content">Open settings</Button></Stack>}
        </AppShell.Main>
      </AppShell>
    </>
  )
}

export default App
