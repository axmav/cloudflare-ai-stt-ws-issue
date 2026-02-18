# Audio Stuttering in SFU WebSocket Adapter (PCM Output)

## Summary

When pulling audio from the SFU via a **WebSocket adapter** (`/adapters/websocket/new` with `outputCodec: "pcm"`), the resulting audio exhibits periodic stuttering/glitching approximately every 3-4 seconds. The same audio played back through a **direct WebRTC SFU listener** (using `pullRemoteTrackToPlayer`) is clear and artifact-free, confirming the issue is isolated to the WebSocket adapter path.

## Environment

- **Cloudflare Calls SFU API**: `https://rtc.live.cloudflare.com/v1`
- **Wrangler**: v4.28.0
- **Worker**: Durable Object-based STT adapter receiving audio via SFU WebSocket adapter
- **Audio source**: m4a file streamed via WebRTC using `HTMLAudioElement.captureStream()`

## Reproduction Steps

### Setup

The demo app has two roles:
- **Publisher** (`/<session>/publisher`): Streams audio to SFU via WebRTC
- **Listener** (`/<session>/player`): Connects to the same SFU session to hear the audio

Two audio delivery paths exist from the SFU:

| Path | Method | Result |
|------|--------|--------|
| **WebRTC listener** | `pullRemoteTrackToPlayer` (standard WebRTC pull) | Clean audio |
| **WebSocket adapter** | `pullTrackToWebSocket` with `outputCodec: "pcm"` | **Stuttering every ~3-4s** |

### Step-by-step

1. **Open the publisher UI** at `/<session>/publisher` and switch to the **STT** tab.

2. **Select an m4a audio file** using the "Select Audio File" button. This loads the file into a hidden `<audio>` element, calls `captureStream()` to get a MediaStream, and publishes it to the SFU via WebRTC.

3. **Click "Start Forwarding"**. This calls the SFU API to create a WebSocket adapter that pulls the published mic track and streams raw PCM to the Durable Object:

   ```
   POST /apps/{appId}/adapters/websocket/new
   {
     "tracks": [{
       "location": "remote",
       "sessionId": "<sfu-session-id>",
       "trackName": "<mic-track-name>",
       "endpoint": "wss://<worker>/stt/sfu-subscribe",
       "outputCodec": "pcm"
     }]
   }
   ```

4. **The Durable Object receives audio** via the WebSocket adapter. Each message is an SFU packet containing PCM payload (stereo, 48kHz, s16le). The DO stores the raw PCM chunks in memory.

5. **Click "Stop Forwarding"**. The DO concatenates all PCM chunks and uploads them to R2 as a `.pcm` file.

6. **Download the `.pcm` file** from R2 and convert to WAV:

   ```bash
   ffmpeg -f s16le -ar 48000 -ac 2 -i recording.pcm output.wav
   ```

7. **Listen to `output.wav`** - you will hear periodic stuttering/glitching approximately every 3-4 seconds.

### Verification: WebRTC listener is clean

To confirm the issue is in the WebSocket adapter path (not the source audio or WebRTC publish):

1. **Open the listener UI** at `/<session>/player` (while the publisher is streaming).
2. **Click "Connect"**. This creates a standard WebRTC listener that pulls the same track from SFU using `pullRemoteTrackToPlayer`.
3. **Listen** - the audio is clear with no stuttering.

This proves the audio source and WebRTC publish path are working correctly. The stuttering is introduced by the SFU WebSocket adapter's PCM output.

## Audio Samples

### Input (original source - clean)

https://github.com/user-attachments/assets/input.m4a

<audio controls src="input.m4a">Your browser does not support the audio element.</audio>

### Output (from WebSocket adapter - stuttering every ~3-4s)

https://github.com/user-attachments/assets/output.wav

<audio controls src="output.wav">Your browser does not support the audio element.</audio>

### Audacity comparison

The screenshot below shows both tracks aligned in Audacity. The top track is the clean input; the bottom track is the WebSocket adapter output. You can clearly see periodic gaps/glitches in the output waveform every ~3-4 seconds.

![Audacity comparison showing stuttering in WebSocket adapter output](issue-audacity.png)

## Technical Details

### Audio pipeline (WebSocket adapter path)

```
m4a file
  -> <audio>.captureStream()
  -> WebRTC PeerConnection (publish to SFU)
  -> SFU WebSocket adapter (pullTrackToWebSocket, outputCodec: "pcm")
  -> WebSocket messages to Durable Object
  -> extractPcmFromSfuPacket() strips SFU packet header
  -> Raw PCM chunks stored in memory (no conversion)
  -> Concatenated and uploaded to R2 as .pcm
  -> ffmpeg converts to .wav
```

### Audio pipeline (WebRTC listener path - works correctly)

```
m4a file
  -> <audio>.captureStream()
  -> WebRTC PeerConnection (publish to SFU)
  -> SFU pullRemoteTrackToPlayer (standard WebRTC pull)
  -> WebRTC PeerConnection (listener receives track)
  -> <audio> element playback -> Clear audio
```

### Key observation

The only difference between the two paths is how audio exits the SFU:
- **WebRTC pull** (`pullRemoteTrackToPlayer`): Clean
- **WebSocket adapter** (`pullTrackToWebSocket` with `outputCodec: "pcm"`): Stuttering

The raw PCM data received by the Durable Object is stored without any modification - no resampling, no format conversion, no buffering logic. The stuttering is present in the raw PCM bytes as received from the WebSocket adapter.

## Changes Made for This Investigation

We modified the [ai-tts-stt example](https://github.com/cloudflare/realtime-examples/tree/main/ai-tts-stt) to enable this investigation:

### Backend (stt-adapter.ts)
- **Audio recording**: `handleSFUAudioPacket` now stores raw PCM chunks in an in-memory buffer alongside the existing STT processing
- **R2 upload**: On `handleStopForwarding`, the accumulated PCM is concatenated and uploaded to R2 as a `.pcm` file with metadata (format, sample rate, channels, ffmpeg conversion command)
- **STT listener endpoint**: Added `/stt/listen` endpoint that allows a WebRTC listener to pull the published mic track directly from SFU (bypassing the WebSocket adapter), used to verify the source audio is clean

### Frontend (publisher UI)
- **m4a file picker**: Added "Select Audio File" button alongside the existing mic button. Uses `HTMLAudioElement.captureStream()` to create a MediaStream from the file and publishes it via the existing WebRTC pipeline
- **STT listener**: Changed the player page to connect to the STT audio stream instead of TTS

### Configuration
- **R2 binding**: Added `AUDIO_BUCKET` R2 binding in `wrangler.jsonc` for storing recorded audio
