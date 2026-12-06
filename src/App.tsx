import { useEffect, useState, type FormEvent } from 'react'
import {
  Alert, Anchor, Button, Card, Container, Divider, Group, PasswordInput,
  Stack, Text, TextInput, Title, UnstyledButton,
} from '@mantine/core'
import { IconHome2, IconLogout, IconSettings } from '@tabler/icons-react'
import { authClient } from './auth-client'

type Page = 'home' | 'settings'
type Settings = { addy: boolean; oidc: boolean; issuer: string; clientId: string; callbackUrl: string }

const call = async (url: string, init?: RequestInit) => {
  const response = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', ...init?.headers } })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || data.message || 'Request failed')
  return data
}

function Login() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    setBusy(true)
    const result = await authClient.signIn.username({ username, password })
    setBusy(false)
    if (result.error) setError('Sign-in failed. Check your credentials and try again.')
    else window.location.assign('/')
  }

  const oidc = async () => {
    setBusy(true)
    setError('')
    const result = await authClient.signIn.sso({ providerId: 'oidc-provider', callbackURL: '/' })
    if (result.error || !result.data?.url) {
      setBusy(false)
      setError('OIDC sign-in is not configured or could not start.')
      return
    }
    window.location.assign(result.data.url)
  }

  return (
    <Container size={440} my="15vh">
      <Stack gap="lg">
        <div><Text c="blue" fw={700} size="sm">CLOAKMAIL</Text><Title order={1} mt="xs">Welcome back</Title><Text c="dimmed" mt="xs">Sign in to manage your aliases.</Text></div>
        <Card withBorder radius="lg" padding="xl">
          <form onSubmit={submit}>
            <Stack>
              {error && <Alert color="red" role="alert">{error}</Alert>}
              <TextInput label="Username" autoComplete="username" value={username} onChange={(e) => setUsername(e.currentTarget.value)} required />
              <PasswordInput label="Password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.currentTarget.value)} required />
              <Button type="submit" loading={busy} fullWidth mt="xs">Sign in with password</Button>
              <Divider label="or" labelPosition="center" />
              <Button variant="light" onClick={oidc} loading={busy} fullWidth>Continue with OIDC</Button>
            </Stack>
          </form>
        </Card>
        <Text size="sm" c="dimmed" ta="center">Private access for the Cloakmail administrator.</Text>
      </Stack>
    </Container>
  )
}

function SettingsPage() {
  const [settings, setSettings] = useState<Settings>({ addy: false, oidc: false, issuer: '', clientId: '', callbackUrl: '' })
  const [addyKey, setAddyKey] = useState('')
  const [oidcSecret, setOidcSecret] = useState('')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [reload] = useState(0)

  const load = async () => {
    const [addy, oidc] = await Promise.all([call('/api/settings/addy'), call('/api/settings/oidc')])
    setSettings({ addy: addy.configured, oidc: oidc.configured, issuer: oidc.issuer, clientId: oidc.clientId ?? '', callbackUrl: oidc.callbackUrl ?? '' })
  }
  useEffect(() => { void load().catch((e: Error) => setError(e.message)) }, [reload])

  const run = async (task: () => Promise<void>) => {
    setError(''); setNotice(''); setBusy(true)
    try { await task() } catch (e) { setError(e instanceof Error ? e.message : 'Request failed') }
    finally { setBusy(false) }
  }

  return (
    <Stack maw={720} gap="lg">
      <div><Title order={2}>Settings</Title><Text c="dimmed" mt="xs">Manage your identity and connected services.</Text></div>
      {error && <Alert color="red" role="alert">{error}</Alert>}
      {notice && <Alert color="green" role="status">{notice}</Alert>}
      <Card withBorder radius="lg" padding="lg">
        <Stack>
          <div><Title order={4}>Admin password</Title><Text size="sm" c="dimmed">Choose a password with at least 12 characters.</Text></div>
          <PasswordInput label="Current password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.currentTarget.value)} />
          <PasswordInput label="New password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.currentTarget.value)} />
          <PasswordInput label="Confirm new password" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.currentTarget.value)} />
          <Button loading={busy} onClick={() => void run(async () => {
            if (newPassword.length < 12 || newPassword !== confirmPassword) throw new Error('New passwords must match and contain at least 12 characters.')
            const result = await authClient.changePassword({ currentPassword, newPassword, revokeOtherSessions: true })
            if (result.error) throw new Error('Password change failed. Check your current password.')
            setCurrentPassword(''); setNewPassword(''); setConfirmPassword(''); setNotice('Password updated; other sessions were revoked.')
          })}>Update password</Button>
        </Stack>
      </Card>
      <Card withBorder radius="lg" padding="lg">
        <Stack>
          <div><Title order={4}>Addy.io API key</Title><Text size="sm" c="dimmed">Key is validated before saving and never returned to the browser.</Text></div>
          <Text size="sm">Status: {settings.addy ? 'Configured' : 'Not configured'}</Text>
          <TextInput label="API key" type="password" autoComplete="new-password" value={addyKey} onChange={(e) => setAddyKey(e.currentTarget.value)} placeholder={settings.addy ? 'Enter a new key to replace it' : 'Paste API key'} />
          <Group>
            <Button loading={busy} onClick={() => void run(async () => { await call('/api/settings/addy', { method: 'PUT', body: JSON.stringify({ apiKey: addyKey }) }); setAddyKey(''); setSettings({ ...settings, addy: true }); setNotice('Addy.io API key saved.') })}>Validate and save</Button>
            {settings.addy && <Button variant="default" loading={busy} onClick={() => void run(async () => { await call('/api/settings/addy/test', { method: 'POST' }); setNotice('Saved Addy.io API key is valid.') })}>Test saved key</Button>}
            {settings.addy && <Button color="red" variant="light" loading={busy} onClick={() => void run(async () => { await call('/api/settings/addy', { method: 'DELETE' }); setSettings({ ...settings, addy: false }); setNotice('Addy.io API key removed.') })}>Remove</Button>}
          </Group>
        </Stack>
      </Card>
      <Card withBorder radius="lg" padding="lg">
        <Stack>
          <div><Title order={4}>OIDC provider</Title><Text size="sm" c="dimmed">Only the configured issuer and subject can sign in.</Text></div>
          <Text size="sm">Status: {settings.oidc ? 'Configured' : 'Not configured'}</Text>
          <TextInput label="Issuer URL" placeholder="https://id.example.com" value={settings.issuer} onChange={(e) => setSettings({ ...settings, issuer: e.currentTarget.value })} />
          <TextInput label="Client ID" value={settings.clientId} onChange={(e) => setSettings({ ...settings, clientId: e.currentTarget.value })} />
          <PasswordInput label="Client secret" autoComplete="new-password" value={oidcSecret} onChange={(e) => setOidcSecret(e.currentTarget.value)} />
          <Button loading={busy} onClick={() => void run(async () => {
            const result = await call('/api/settings/oidc', { method: 'PUT', body: JSON.stringify({ issuer: settings.issuer, clientId: settings.clientId, clientSecret: oidcSecret }) })
            setOidcSecret(''); setSettings({ ...settings, oidc: true, callbackUrl: result.callbackUrl }); setNotice('OIDC configuration saved.')
          })}>Save OIDC configuration</Button>
          {settings.oidc && <Text size="sm">Register this callback URL with your OIDC provider: <Anchor href={settings.callbackUrl}>{settings.callbackUrl}</Anchor></Text>}
        </Stack>
      </Card>
    </Stack>
  )
}

function App() {
  const { data: session, isPending } = authClient.useSession()
  const [page, setPage] = useState<Page>('home')
  if (isPending) return <Container py="xl"><Text>Loading session…</Text></Container>
  if (!session) return <Login />
  return (
    <div style={{ minHeight: '100vh', display: 'flex' }}>
      <nav style={{ width: 80, borderRight: '1px solid var(--mantine-color-default-border)', padding: 16, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }} aria-label="Main navigation">
        <Text fw={800} c="blue" my="xs">C</Text>
        <UnstyledButton aria-label="Home" title="Home" data-active={page === 'home'} onClick={() => setPage('home')} style={{ padding: 12, borderRadius: 8 }}><IconHome2 /></UnstyledButton>
        <UnstyledButton aria-label="Settings" title="Settings" data-active={page === 'settings'} onClick={() => setPage('settings')} style={{ padding: 12, borderRadius: 8 }}><IconSettings /></UnstyledButton>
        <div style={{ flex: 1 }} />
        <UnstyledButton aria-label="Sign out" title="Sign out" onClick={() => void authClient.signOut()} style={{ padding: 12, borderRadius: 8 }}><IconLogout /></UnstyledButton>
      </nav>
      <main style={{ flex: 1, padding: '32px clamp(16px, 4vw, 56px)', minWidth: 0 }}>
        {page === 'settings' ? <SettingsPage /> : <Stack><Title order={2}>Cloakmail</Title><Text c="dimmed">Alias dashboard is ready for your Addy.io integration.</Text><Button variant="light" w="fit-content" onClick={() => setPage('settings')}>Open settings</Button></Stack>}
      </main>
    </div>
  )
}

export default App
