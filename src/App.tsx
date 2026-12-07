import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  Alert, Anchor, AppShell, Badge, Box, Burger, Button, Card, Center, Container, Divider, Group,
  Loader, NavLink, PasswordInput, ScrollArea, SimpleGrid, Stack, Text, TextInput, ThemeIcon, Title,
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
    setBusy(true)
    try {
      await call('/api/login', { method: 'POST', body: JSON.stringify({ password }) })
      window.location.assign('/')
    } catch {
      setError('Sign-in failed.')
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
        setError('OIDC sign-in failed.')
        return
      }
      window.location.assign(result.data.url)
    } catch {
      setError('OIDC sign-in failed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Container size={440} my="15vh">
      <Stack gap="lg">
        <div><Text c="blue" fw={700} size="sm">CLOAKMAIL</Text><Title order={1} mt="xs">Sign in</Title><Text c="dimmed" mt="xs">Admin access only.</Text></div>
        <Card withBorder radius="lg" padding="xl">
          <form onSubmit={submit}>
            <Stack>
              {error && <Alert color="red" role="alert">{error}</Alert>}
              {oidcStatus === 'error' && <Alert color="red" role="alert">OIDC unavailable.</Alert>}
              <PasswordInput label="Admin password" name="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.currentTarget.value)} required />
              <Button type="submit" loading={busy} fullWidth mt="xs">Sign in with password</Button>
              {oidcStatus === 'enabled' && <>
                <Divider label="or" labelPosition="center" />
                <Button variant="light" onClick={oidc} loading={busy} fullWidth>Continue with OIDC</Button>
              </>}
            </Stack>
          </form>
        </Card>
      </Stack>
    </Container>
  )
}

function useUnsavedChanges(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
}

function SettingsCard({ icon, color, title, description, badge, children }: {
  icon: ReactNode; color: string; title: string; description: string; badge?: ReactNode; children: ReactNode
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
          <Button type="submit" loading={busy} disabled={busy} w="fit-content">Update password</Button>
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
      .then((value) => { if (isAddySettingsResponse(value)) setConfigured(value.configured); else setError('Could not load settings.') })
      .catch((e) => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Could not load settings.') })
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

  if (loading) return <SettingsCard icon={<IconKey size={22} />} color="teal" title="Addy.io key" description="Validated before saving."><Center mih={120} role="status" aria-busy="true"><Loader size="sm" aria-label="Loading Addy.io settings…" /></Center></SettingsCard>

  return (
    <SettingsCard icon={<IconKey size={22} />} color="teal" title="Addy.io key" description="Validated before saving." badge={<StatusBadge configured={configured} />}>
      <form onSubmit={submit} noValidate>
        <Stack>
          {error && <Alert color="red" role="alert">{error}</Alert>}
          {notice && <Alert color="green" role="status">{notice}</Alert>}
          <PasswordInput label="API key" name="apiKey" autoComplete="off" spellCheck={false} required ref={addyKeyRef} error={fieldErrors.addyKey} value={addyKey} onChange={(e) => setAddyKey(e.currentTarget.value)} placeholder={configured ? 'New key…' : 'API key…'} />
          <Group>
            <Button type="submit" loading={busy === 'save'} disabled={busy !== null}>Save key</Button>
            {configured && <Button type="button" variant="default" loading={busy === 'test'} disabled={busy !== null} onClick={() => void run('test', async () => { await call('/api/settings/addy/test', { method: 'POST' }); setNotice('Key is valid.') })}>Test key</Button>}
            {configured && <Button type="button" color="red" variant="light" loading={busy === 'remove'} disabled={busy !== null} onClick={() => { if (window.confirm('Remove saved key? Aliases will stop working.')) void run('remove', async () => { await call('/api/settings/addy', { method: 'DELETE' }); setConfigured(false); setNotice('Key removed.') }) }}>Remove key</Button>}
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
        if (!isOidcSettingsResponse(value)) { setError('Could not load settings.'); return }
        setConfigured(value.configured)
        setIssuer(value.issuer)
        setClientId(value.clientId ?? '')
        setCallbackUrl(value.callbackUrl ?? '')
        setBaseline({ issuer: value.issuer, clientId: value.clientId ?? '' })
      })
      .catch((e) => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Could not load settings.') })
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

  if (loading) return <SettingsCard icon={<IconShieldLock size={22} />} color="indigo" title="OIDC" description="Pinned to the admin email."><Center mih={120} role="status" aria-busy="true"><Loader size="sm" aria-label="Loading OIDC settings…" /></Center></SettingsCard>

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
          {configured && <Text size="sm" style={{ wordBreak: 'break-all' }}>Callback URL: <Anchor href={callbackUrl}>{callbackUrl}</Anchor></Text>}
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
            <Title id="services-heading" order={2} size="sm" tt="uppercase" c="dimmed" fw={600}>Connected services</Title>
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
        navbar={{ width: 260, breakpoint: 'sm', collapsed: { mobile: !opened } }}
        padding={{ base: 'md', sm: 'xl' }}
      >
        <AppShell.Header>
          <Group h="100%" px="md" gap="sm">
            <Burger opened={opened} onClick={toggle} hiddenFrom="sm" size="sm" aria-label="Toggle navigation" />
            <Anchor href="#home" underline="never" fw={800} c="blue" onClick={close}>Cloakmail</Anchor>
          </Group>
        </AppShell.Header>
        <AppShell.Navbar p="md" component="nav" aria-label="Main navigation">
          <AppShell.Section grow component={ScrollArea}>
            <Stack gap={4}>
              <NavLink color="blue" href="#home" label="Home" description="Alias dashboard" leftSection={<IconHome2 size={18} aria-hidden="true" />} active={page === 'home'} aria-current={page === 'home' ? 'page' : undefined} variant="light" onClick={close} />
              <NavLink color="blue" href="#settings" label="Settings" description="Account and integrations" leftSection={<IconSettings size={18} aria-hidden="true" />} active={page === 'settings'} aria-current={page === 'settings' ? 'page' : undefined} variant="light" onClick={close} />
            </Stack>
          </AppShell.Section>
          <AppShell.Section>
            <Divider mb="sm" />
            <Stack gap={4}>
              <Text size="xs" c="dimmed" truncate>{session.user.email}</Text>
              <NavLink component="button" color="red" variant="subtle" label="Sign out" leftSection={<IconLogout size={18} aria-hidden="true" />} onClick={() => void authClient.signOut()} />
            </Stack>
          </AppShell.Section>
        </AppShell.Navbar>
        <AppShell.Main id="main-content" tabIndex={-1}>
          {page === 'settings' ? <SettingsPage /> : <Container size={720} px={0}><Stack gap="md"><Title order={1}>Cloakmail</Title><Text c="dimmed">Connect Addy.io in Settings.</Text><Button component="a" href="#settings" variant="light" w="fit-content">Open Settings</Button></Stack></Container>}
        </AppShell.Main>
      </AppShell>
    </>
  )
}

export default App
