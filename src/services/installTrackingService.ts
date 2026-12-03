import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';

export type InstallEventType = 'button_click' | 'app_installed';
export type InstallButtonLocation = 'login_screen' | 'top_bar' | 'browser_event';
export type InstallPlatform = 'android' | 'ios' | 'desktop' | 'other';

interface QueuedInstallEvent {
  eventId: string;
  eventType: InstallEventType;
  buttonLocation: InstallButtonLocation;
  platform: InstallPlatform;
}

const PENDING_EVENTS_KEY = 'ultrai_med_pending_install_events';
const APP_INSTALLED_SENT_KEY = 'ultrai_med_app_installed_logged';
const EVENT_ID_REGEX = /^[a-zA-Z0-9_-]{16,64}$/;
const MAX_QUEUED_EVENTS = 10;

function detectPlatform(): InstallPlatform {
  if (typeof window === 'undefined') return 'other';
  const ua = window.navigator.userAgent.toLowerCase();
  const nav = window.navigator as Navigator & { maxTouchPoints?: number };
  const isIPadOS =
    window.navigator.platform === 'MacIntel' && (nav.maxTouchPoints ?? 0) > 1;

  if (/iphone|ipad|ipod/.test(ua) || isIPadOS) return 'ios';
  if (/android/.test(ua)) return 'android';
  if (/windows|macintosh|mac os x|linux|cros/.test(ua)) return 'desktop';
  return 'other';
}

function generateEventId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `evt_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  const fallback = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}_${Math.random().toString(36).slice(2, 12)}`;
  return `evt_${fallback}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
}

function readQueuedEvents(): QueuedInstallEvent[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PENDING_EVENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is QueuedInstallEvent =>
        typeof item === 'object' &&
        item !== null &&
        typeof item.eventId === 'string' &&
        EVENT_ID_REGEX.test(item.eventId) &&
        (item.eventType === 'button_click' || item.eventType === 'app_installed') &&
        (item.buttonLocation === 'login_screen' ||
          item.buttonLocation === 'top_bar' ||
          item.buttonLocation === 'browser_event') &&
        (item.platform === 'android' ||
          item.platform === 'ios' ||
          item.platform === 'desktop' ||
          item.platform === 'other')
    );
  } catch {
    return [];
  }
}

function writeQueuedEvents(events: QueuedInstallEvent[]): void {
  if (typeof window === 'undefined') return;
  try {
    if (events.length === 0) {
      window.localStorage.removeItem(PENDING_EVENTS_KEY);
    } else {
      window.localStorage.setItem(
        PENDING_EVENTS_KEY,
        JSON.stringify(events.slice(-MAX_QUEUED_EVENTS))
      );
    }
  } catch {
    // Ignore storage restrictions
  }
}

async function sendEventToFirestore(event: QueuedInstallEvent): Promise<boolean> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified) {
    return false;
  }
  try {
    await setDoc(doc(db, 'install_events', event.eventId), {
      eventId: event.eventId,
      uid: currentUser.uid,
      eventType: event.eventType,
      buttonLocation: event.buttonLocation,
      platform: event.platform,
      createdAt: serverTimestamp(),
    });
    return true;
  } catch {
    return false;
  }
}

export async function trackInstallEvent(
  eventType: InstallEventType,
  buttonLocation: InstallButtonLocation
): Promise<void> {
  if (typeof window === 'undefined') return;

  if (eventType === 'app_installed') {
    try {
      if (window.localStorage.getItem(APP_INSTALLED_SENT_KEY) === '1') {
        return;
      }
    } catch {
      // Ignore storage errors
    }
  }

  const event: QueuedInstallEvent = {
    eventId: generateEventId(),
    eventType,
    buttonLocation,
    platform: detectPlatform(),
  };

  const sent = await sendEventToFirestore(event);
  if (sent) {
    if (eventType === 'app_installed') {
      try {
        window.localStorage.setItem(APP_INSTALLED_SENT_KEY, '1');
      } catch {
        // Ignore storage errors
      }
    }
    return;
  }

  const queued = readQueuedEvents();
  if (
    eventType === 'app_installed' &&
    queued.some((e) => e.eventType === 'app_installed')
  ) {
    return;
  }
  queued.push(event);
  writeQueuedEvents(queued);
}

export async function flushPendingInstallEvents(): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified) return;

  const queued = readQueuedEvents();
  if (queued.length === 0) return;

  const remaining: QueuedInstallEvent[] = [];
  for (const event of queued) {
    const sent = await sendEventToFirestore(event);
    if (sent) {
      if (event.eventType === 'app_installed') {
        try {
          window.localStorage.setItem(APP_INSTALLED_SENT_KEY, '1');
        } catch {
          // Ignore storage errors
        }
      }
    } else {
      remaining.push(event);
    }
  }
  writeQueuedEvents(remaining);
}
