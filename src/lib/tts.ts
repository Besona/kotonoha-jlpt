const PREFERRED_JA_VOICES = [
  'Kyoko',
  'O-Ren',
  'Hattori',
  'Google 日本語',
  'Microsoft Nanami',
  'Microsoft Haruka',
  'Otoya',
];

export function isTtsSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function getJapaneseVoices(): SpeechSynthesisVoice[] {
  if (!isTtsSupported()) return [];
  const voices = window.speechSynthesis.getVoices();
  return voices.filter((v) => v.lang.toLowerCase().startsWith('ja'));
}

function pickBestVoice(preferredName: string): SpeechSynthesisVoice | null {
  const jaVoices = getJapaneseVoices();
  if (jaVoices.length === 0) return null;

  if (preferredName) {
    const exact = jaVoices.find((v) => v.name === preferredName);
    if (exact) return exact;
  }

  for (const hint of PREFERRED_JA_VOICES) {
    const match = jaVoices.find((v) => v.name.includes(hint));
    if (match) return match;
  }

  return jaVoices.find((v) => v.localService) ?? jaVoices[0];
}

export function speakJapanese(
  text: string,
  options?: { rate?: number; voiceName?: string },
): void {
  if (!isTtsSupported() || !text.trim()) return;

  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'ja-JP';
    utter.rate = options?.rate ?? 0.95;
    utter.pitch = 1.0;

    const voice = pickBestVoice(options?.voiceName ?? '');
    if (voice) {
      utter.voice = voice;
    }

    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore browser autoplay restrictions gracefully
  }
}

export function stopSpeaking(): void {
  if (!isTtsSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore
  }
}
