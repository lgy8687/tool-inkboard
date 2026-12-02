import { outputSize } from "../core/layout.ts";
import type { Project } from "../core/types.ts";
import { preloadImages, renderFrame } from "./draw.ts";

export const FFMPEG_AAC_HINT =
  'ffmpeg -y -i input.mp4 -f lavfi -i anullsrc=channel_layout=stereo:sample_rate=48000 -c:v copy -c:a aac -shortest -movflags +faststart output.mp4';

/** ffmpeg 生成的 AAC-LC 静音帧，48 kHz 立体声，1024 个采样。浏览器不能编码 AAC 时用它补音轨。 */
const SILENT_AAC_FRAME = Uint8Array.from([0x21, 0x10, 0x04, 0x60, 0x8c, 0x1c]);
const AAC_AUDIO_SPECIFIC_CONFIG = Uint8Array.from([0x11, 0x90]);
const AAC_FRAME_SECONDS = 1024 / 48_000;

export interface ExportOptions {
  longSide: number;
  signal?: AbortSignal;
  onProgress?: (ratio: number) => void;
}

export interface ExportResult {
  blob: Blob;
  hasAudio: boolean;
  width: number;
  height: number;
  note: string;
}

export async function exportProjectMp4(project: Project, options: ExportOptions): Promise<ExportResult> {
  if (typeof VideoEncoder === "undefined") {
    throw new Error("这个浏览器不能编码 H.264。请用 Chrome 或 Edge 打开后再导出。");
  }
  const { width, height } = outputSize(project.aspect, options.longSide);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("无法创建导出画布。");

  await document.fonts.load('64px "Ma Shan Zheng"');
  await document.fonts.load('32px "WenQuanYi Micro Hei"');
  await preloadImages(project);

  const {
    AudioBufferSource,
    BufferTarget,
    CanvasSource,
    EncodedAudioPacketSource,
    EncodedPacket,
    Mp4OutputFormat,
    Output,
    Quality,
    getFirstEncodableAudioCodec,
    getFirstEncodableVideoCodec,
  } = await import("mediabunny");

  const pixels = width * height;
  const videoBitrate = Math.round(1_700_000 * (pixels / (1920 * 1080)));
  const videoCodec = await getFirstEncodableVideoCodec(["avc"], {
    width,
    height,
    bitrate: videoBitrate,
    frameRate: project.fps,
  });
  if (!videoCodec) {
    throw new Error(`当前浏览器不能把 ${width}×${height} 编成 H.264。`);
  }

  const audioBitrate = 96_000;
  const audioCodec = await getFirstEncodableAudioCodec(["aac"], {
    numberOfChannels: 2,
    sampleRate: 48_000,
    bitrate: audioBitrate,
  });

  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: "in-memory" }),
    target: new BufferTarget(),
  });
  const video = new CanvasSource(canvas, {
    codec: videoCodec,
    quality: new Quality({ bitrate: videoBitrate }),
    keyFrameInterval: 2,
  });
  output.addVideoTrack(video, { frameRate: project.fps });

  let audio: InstanceType<typeof AudioBufferSource> | null = null;
  let audioContext: AudioContext | null = null;
  let voiced = false;
  if (audioCodec && typeof AudioContext !== "undefined") {
    try {
      audioContext = new AudioContext({ sampleRate: 48_000 });
      audio = new AudioBufferSource({
        codec: audioCodec,
        quality: new Quality({ bitrate: audioBitrate }),
      });
      output.addAudioTrack(audio);
    } catch {
      audio = null;
      void audioContext?.close();
      audioContext = null;
    }
  }

  let packetAudio: InstanceType<typeof EncodedAudioPacketSource> | null = null;
  if (!audio) {
    packetAudio = new EncodedAudioPacketSource("aac");
    output.addAudioTrack(packetAudio);
  }

  let decoded: AudioBuffer | null = null;
  if (audio && audioContext && project.narration?.src) {
    try {
      const bytes = await fetch(project.narration.src).then((response) => response.arrayBuffer());
      decoded = await audioContext.decodeAudioData(bytes);
      voiced = decoded.duration > 0.2;
    } catch {
      decoded = null;
    }
  }

  output.setMetadataTags({ title: project.title });
  await output.start();

  const fps = project.fps;
  const totalFrames = Math.max(1, Math.ceil((project.durationMs / 1000) * fps));
  let audioSeconds = 0;
  let packetTime = 0;
  let packetSeq = 0;
  const sampleRate = 48_000;

  const pushSilentPackets = async (untilSeconds: number) => {
    if (!packetAudio) return;
    while (packetTime + 0.0001 < untilSeconds) {
      const packet = new EncodedPacket(SILENT_AAC_FRAME.slice(), "key", packetTime, AAC_FRAME_SECONDS, packetSeq);
      await packetAudio.add(
        packet,
        packetSeq === 0
          ? {
              decoderConfig: {
                codec: "mp4a.40.2",
                sampleRate: 48_000,
                numberOfChannels: 2,
                description: AAC_AUDIO_SPECIFIC_CONFIG,
              },
            }
          : undefined,
      );
      packetTime += AAC_FRAME_SECONDS;
      packetSeq += 1;
    }
  };

  try {
    for (let frame = 0; frame < totalFrames; frame += 1) {
      if (options.signal?.aborted) {
        await output.cancel();
        throw new DOMException("导出已取消", "AbortError");
      }
      const timeMs = (frame / fps) * 1000;
      renderFrame(ctx, project, Math.min(timeMs, project.durationMs), { fit: "fill" });
      await video.add(frame / fps, 1 / fps, { keyFrame: frame % (fps * 2) === 0 });

      const covered = (frame + 1) / fps;
      if (audio && audioContext && audioSeconds + 0.05 < covered) {
        const buffer = audioContext.createBuffer(2, sampleRate, sampleRate);
        if (decoded) copyNarration(buffer, decoded, audioSeconds);
        await audio.add(buffer);
        audioSeconds += 1;
      }
      await pushSilentPackets(covered);
      if (frame % 2 === 0) options.onProgress?.(frame / totalFrames);
      if (frame % 3 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
    }

    const duration = totalFrames / fps;
    if (audio && audioContext) {
      while (audioSeconds + 0.05 < duration) {
        const buffer = audioContext.createBuffer(2, sampleRate, sampleRate);
        if (decoded) copyNarration(buffer, decoded, audioSeconds);
        await audio.add(buffer);
        audioSeconds += 1;
      }
    }
    await pushSilentPackets(duration);

    await output.finalize();
  } finally {
    await audioContext?.close().catch(() => undefined);
  }

  const buffer = output.target.buffer;
  if (!buffer) throw new Error("导出没有产生文件。");
  const hasAudio = Boolean(audio || packetAudio);
  const note = !hasAudio
    ? "已写入 H.264 视频，但没能加上 AAC。可以用本机 ffmpeg 补一条音轨。"
    : voiced
      ? "已写入 H.264 和口播 AAC。字幕按短句烧在画面下方。"
      : "已写入 H.264 视频和一条静音 AAC。台词烧在画面下方，方便静音观看。";
  return {
    blob: new Blob([buffer], { type: "video/mp4" }),
    hasAudio,
    width,
    height,
    note,
  };
}

function copyNarration(target: AudioBuffer, source: AudioBuffer, offsetSeconds: number): void {
  const start = Math.max(0, Math.round(offsetSeconds * source.sampleRate));
  for (let channel = 0; channel < target.numberOfChannels; channel += 1) {
    const output = target.getChannelData(channel);
    const input = source.getChannelData(Math.min(channel, source.numberOfChannels - 1));
    if (!input) continue;
    for (let index = 0; index < output.length; index += 1) {
      output[index] = input[start + index] ?? 0;
    }
  }
}
