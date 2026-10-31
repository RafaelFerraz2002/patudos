// Keeps `adb reverse` set for every connected Android device (S24 over USB or the emulator), so the app's
// `localhost` URLs reach the Mac: API 3000, web 3001, MinIO 9000, Metro 8081. Checks every 2 s, so plugging the
// cable back in or rebooting the phone needs nothing by hand (docs/testar-no-telemovel.md §2B).
//   node scripts/usb-ports.mjs              watch until Ctrl+C
//   node scripts/usb-ports.mjs --once       apply once and exit
//   node scripts/usb-ports.mjs -- <cmd...>  watch while <cmd> runs (pnpm dev / android), exit with its code
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const PORTS = [3000, 3001, 9000, 8081];
const POLL_MS = 2000;
const TAG = '[usb-ports]';

let adbMissingLogged = false;

async function connectedDevices() {
  const { stdout } = await run('adb', ['devices']);
  return stdout
    .split('\n')
    .slice(1)
    .map((line) => line.trim().split(/\s+/))
    .filter(([serial, state]) => serial && state === 'device')
    .map(([serial]) => serial);
}

async function missingPorts(serial) {
  const { stdout } = await run('adb', ['-s', serial, 'reverse', '--list']);
  return PORTS.filter((port) => !new RegExp(`tcp:${port} tcp:${port}\\b`).test(stdout));
}

async function tick() {
  let serials;
  try {
    serials = await connectedDevices();
  } catch (error) {
    if (error.code === 'ENOENT' && !adbMissingLogged) {
      adbMissingLogged = true;
      console.warn(`${TAG} adb not found (Android SDK platform-tools); ports are not forwarded`);
    }
    return;
  }
  for (const serial of serials) {
    try {
      const missing = await missingPorts(serial);
      for (const port of missing) {
        await run('adb', ['-s', serial, 'reverse', `tcp:${port}`, `tcp:${port}`]);
      }
      if (missing.length > 0)
        console.log(`${TAG} ${serial}: localhost ${PORTS.join(', ')} → this Mac`);
    } catch {
      // Device still booting or USB debugging not yet authorized: the next tick retries.
    }
  }
}

function watch() {
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    await tick();
    busy = false;
  }, POLL_MS);
  void tick();
  return timer;
}

const args = process.argv.slice(2);

if (args[0] === '--once') {
  await tick();
} else if (args[0] === '--') {
  const [command, ...commandArgs] = args.slice(1);
  const timer = watch();
  const child = spawn(command, commandArgs, { stdio: 'inherit' });
  // Ctrl+C reaches the child too (same process group); exit when it does.
  process.on('SIGINT', () => {});
  process.on('SIGTERM', () => child.kill('SIGTERM'));
  child.on('exit', (code, signal) => {
    clearInterval(timer);
    process.exit(code ?? (signal ? 1 : 0));
  });
} else {
  watch();
  console.log(`${TAG} watching for Android devices (Ctrl+C to stop)`);
}
