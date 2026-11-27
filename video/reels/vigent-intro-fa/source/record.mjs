import { access, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { speechText } from './story.mjs';

const model = 'google/gemini-3.8-flash-tts';
const voice = 'Algieba';
const endpoint = 'https://openrouter.ai/api/v1/audio/speech';
const destination = new URL('audio/narration.wav', import.meta.url);
const sampleRate = 24000;
const instructions = [
  'Speak the provided Persian script exactly once as one uninterrupted recording.',
  'Use a warm, clear male narrator with a native Tehran Persian accent.',
  'Ask the opening question directly, like talking to the owner of an online shop.',
  'Stay conversational and steady, with short natural pauses at the paragraph breaks.',
  'Aim for about 34 to 37 seconds and pronounce ویجِنت as VEE-jent.',
  'Read only the script, without adding any commentary or sounds.',
].join(' ');

function pcmToWave(pcm) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

if (!process.argv.includes('--replace') && await access(destination).then(() => true, () => false)) {
  throw new Error('A narration take already exists. Use --replace to record it again.');
}

const dotenv = parseEnv(await readFile('.env', 'utf8').catch(() => ''));
const key = process.env.OPENROUTER_API_KEY || dotenv.OPENROUTER_API_KEY;
if (!key) throw new Error('OPENROUTER_API_KEY is required to record narration.');

const response = await fetch(endpoint, {
  method: 'POST',
  redirect: 'error',
  signal: AbortSignal.timeout(140000),
  headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
  body: JSON.stringify({ model, voice, input: speechText, instructions, response_format: 'pcm' }),
});

const type = response.headers.get('content-type') || '';
if (!response.ok || !type.includes('audio/pcm') || !type.includes('rate=24000') || !type.includes('channels=1')) {
  throw new Error(`OpenRouter speech returned HTTP ${response.status} (${type})`);
}

const pcm = Buffer.from(await response.arrayBuffer());
const duration = pcm.length / (sampleRate * 2);
if (duration < 21 || duration > 64 || pcm.length % 2 !== 0) {
  throw new Error(`Unexpected narration length: ${duration.toFixed(2)} seconds`);
}

await mkdir(new URL('audio/', import.meta.url), { recursive: true });
const temporary = new URL(destination.href + '.tmp');
await writeFile(temporary, pcmToWave(pcm));
await rename(temporary, destination);
await writeFile(new URL('audio/recording.json', import.meta.url), JSON.stringify({
  model, voice, endpoint, sampleRate, channels: 1, duration, takes: 1,
}, null, 2) + '\n');
console.log(`Recorded one ${duration.toFixed(2)}-second Persian take with ${voice} via OpenRouter.`);
