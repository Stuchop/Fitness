// Screen behaviour with an in-memory backend: happy paths, invalid input
// (400-equivalent), locked/wrong passcode (401-equivalent), lock-out and
// limits (403-equivalent), and safe rendering of user-entered text.

import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AboutYou } from '@/app/screens/AboutYou';
import { Goals } from '@/app/screens/Goals';
import { Kit } from '@/app/screens/Kit';
import { Settings } from '@/app/screens/Settings';
import { Unlock } from '@/app/screens/Unlock';
import { IDLE_LOCK_MS, StoreProvider } from '@/app/store';
import { MemoryBackend } from '@/storage/backend';
import { Vault } from '@/storage/vault';

const ITER = 100_000;

async function backendWithPasscode(passcode: string) {
  const backend = new MemoryBackend();
  await new Vault(backend, { iterations: ITER }).setPasscode(passcode);
  return backend;
}

function renderApp(backend: MemoryBackend, ui: ReactNode, path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <StoreProvider
        openBackend={async () => backend}
        renderLocked={() => <Unlock />}
        renderLoading={(s) => <p>{s.kind === 'loading' ? 'Opening…' : s.message}</p>}
      >
        <Routes>
          <Route path="*" element={ui} />
        </Routes>
      </StoreProvider>
    </MemoryRouter>,
  );
}

afterEach(() => {
  vi.useRealTimers();
});

describe('Kit', () => {
  it('adds a custom item and shows it as plain text (happy path)', async () => {
    const user = userEvent.setup();
    renderApp(new MemoryBackend(), <Kit />);
    await user.click(await screen.findByLabelText('Something else'));
    await user.type(screen.getByLabelText('What is it?'), 'Sandbag (20kg)');
    await user.click(screen.getByRole('button', { name: 'Add to kit' }));
    expect(await screen.findByText('Sandbag (20kg)')).toBeInTheDocument();
  });

  it('rejects a name containing markup and never renders it as HTML (400)', async () => {
    const user = userEvent.setup();
    const { container } = renderApp(new MemoryBackend(), <Kit />);
    await user.click(await screen.findByLabelText('Something else'));
    await user.type(screen.getByLabelText('What is it?'), '<img src=x onerror=alert(1)>');
    await user.click(screen.getByRole('button', { name: 'Add to kit' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/invalid/i);
    expect(container.querySelector('img')).toBeNull();
  });
});

describe('About you', () => {
  it('shows field errors for an under-18 birth year (400)', async () => {
    const user = userEvent.setup();
    renderApp(new MemoryBackend(), <AboutYou />);
    await user.type(await screen.findByLabelText('Year you were born'), String(new Date().getFullYear() - 10));
    await user.click(screen.getByLabelText('I am 18 or over'));
    await user.type(screen.getByLabelText('Height (cm)'), '170');
    await user.type(screen.getByLabelText('Weight (kg)'), '70');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/18 or over to use this app/)).toBeInTheDocument();
    expect(screen.getByLabelText('Year you were born')).toHaveAttribute('aria-invalid', 'true');
  });
});

describe('Goals', () => {
  it('explains why no plan can be made before set-up is finished', async () => {
    const user = userEvent.setup();
    renderApp(new MemoryBackend(), <Goals />);
    await user.click(await screen.findByRole('button', { name: 'Add goal' }));
    await user.click(await screen.findByRole('button', { name: 'Make a plan' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/set up|profile|health/i);
    expect(screen.getByRole('link', { name: /left to set up/ })).toBeInTheDocument();
  });

  it('hides the add form at 5 active goals (limit)', async () => {
    const user = userEvent.setup();
    renderApp(new MemoryBackend(), <Goals />);
    for (let i = 0; i < 5; i++) {
      await user.click(await screen.findByRole('button', { name: 'Add goal' }));
      await screen.findAllByText('General fitness', { selector: 'h2' });
    }
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Add goal' })).toBeNull());
  });
});

describe('Locking', () => {
  it('shows the unlock screen, rejects a wrong passcode (401) and opens with the right one', async () => {
    const user = userEvent.setup();
    renderApp(await backendWithPasscode('correct horse'), <p>Inside the app</p>);
    await user.type(await screen.findByLabelText('Passcode'), 'wrong horse');
    await user.click(screen.getByRole('button', { name: 'Unlock' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('That passcode is not right.');
    expect(screen.queryByText('Inside the app')).toBeNull();
    await user.type(screen.getByLabelText('Passcode'), 'correct horse');
    await user.click(screen.getByRole('button', { name: 'Unlock' }));
    expect(await screen.findByText('Inside the app')).toBeInTheDocument();
  });

  it('locks out after repeated wrong passcodes (403)', async () => {
    const user = userEvent.setup();
    renderApp(await backendWithPasscode('correct horse'), <p>Inside the app</p>);
    for (let i = 0; i < 5; i++) {
      await user.type(await screen.findByLabelText('Passcode'), 'nope nope');
      await user.click(screen.getByRole('button', { name: 'Unlock' }));
      await screen.findByRole('alert');
    }
    expect(screen.getByRole('alert')).toHaveTextContent(/Too many wrong passcodes/);
  });

  it('locks itself after 10 idle minutes', async () => {
    const user = userEvent.setup();
    renderApp(await backendWithPasscode('correct horse'), <p>Inside the app</p>);
    await user.type(await screen.findByLabelText('Passcode'), 'correct horse');
    await user.click(screen.getByRole('button', { name: 'Unlock' }));
    await screen.findByText('Inside the app');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    window.dispatchEvent(new Event('pointerdown'));
    act(() => {
      vi.advanceTimersByTime(IDLE_LOCK_MS + 1);
    });
    vi.useRealTimers();
    expect(await screen.findByLabelText('Passcode')).toBeInTheDocument();
  });
});

describe('Settings', () => {
  it('refuses to set mismatched passcodes', async () => {
    const user = userEvent.setup();
    renderApp(new MemoryBackend(), <Settings />);
    await user.type(await screen.findByLabelText('New passcode'), 'correct horse');
    await user.type(screen.getByLabelText('New passcode again'), 'correct house');
    await user.click(screen.getByRole('button', { name: 'Set passcode' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("don't match");
  });

  it('keeps Delete everything disabled until DELETE is typed', async () => {
    const user = userEvent.setup();
    renderApp(new MemoryBackend(), <Settings />);
    const button = await screen.findByRole('button', { name: 'Delete everything' });
    expect(button).toBeDisabled();
    await user.type(screen.getByLabelText('Type DELETE to confirm'), 'DELETE');
    expect(button).toBeEnabled();
  });
});
