import { EventEmitter } from 'node:events';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { openWindowsRecycleBin } from '../electron/main/recycleBin';

const { spawn } = vi.hoisted(() => ({ spawn: vi.fn() }));
vi.mock('node:child_process', () => ({ spawn }));

describe('Windows Recycle Bin shortcut', () => {
  beforeEach(() => spawn.mockReset());

  it('opens the Windows shell namespace without accepting a path from the renderer', async () => {
    const child = Object.assign(new EventEmitter(), { unref: vi.fn() });
    spawn.mockReturnValue(child);
    const result = openWindowsRecycleBin('win32');
    child.emit('spawn');
    expect(await result).toEqual({ ok: true });
    expect(spawn).toHaveBeenCalledWith(expect.stringContaining('explorer.exe'),
      ['shell:RecycleBinFolder'], { detached: true, stdio: 'ignore' });
    expect(child.unref).toHaveBeenCalledOnce();
  });

  it('reports launch failures', async () => {
    const child = new EventEmitter();
    spawn.mockReturnValue(child);
    const result = openWindowsRecycleBin('win32');
    child.emit('error', new Error('launch failed'));
    expect((await result).ok).toBe(false);
  });

  it('does not launch Explorer on other platforms', async () => {
    expect((await openWindowsRecycleBin('linux')).ok).toBe(false);
    expect(spawn).not.toHaveBeenCalled();
  });
});
