"""把已经切好的弹幕合成一条中文口播，并记下每条的起止时间。"""

import asyncio
import json
import subprocess
import sys
import wave
from pathlib import Path

import edge_tts

VOICE = "zh-CN-XiaoxiaoNeural"
RATE = "+12%"
HEAD_MS = 180
TAIL_MS = 420
CLAUSE_GAP_MS = 70
PARAGRAPH_GAP_MS = 380


async def synthesize(text: str, path: Path) -> None:
    communicate = edge_tts.Communicate(text, VOICE, rate=RATE)
    await communicate.save(str(path))


def to_wav(source: Path, target: Path) -> None:
    subprocess.check_call(
        ["ffmpeg", "-y", "-i", str(source), "-ar", "24000", "-ac", "1", str(target)],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def read_wav(path: Path) -> tuple[int, int, int, bytes]:
    with wave.open(str(path)) as handle:
        return handle.getframerate(), handle.getsampwidth(), handle.getnchannels(), handle.readframes(handle.getnframes())


def silence(rate: int, width: int, channels: int, milliseconds: int) -> bytes:
    frames = int(rate * milliseconds / 1000)
    return b"\x00" * frames * width * channels


def duration_ms(frame_count: int, rate: int, width: int, channels: int) -> int:
    samples = frame_count / (width * channels)
    return round(samples / rate * 1000)


async def main() -> None:
    spec = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    work = Path(sys.argv[2])
    work.mkdir(parents=True, exist_ok=True)
    clauses = spec["clauses"]
    pieces: list[bytes] = []
    cues: list[dict[str, int]] = []
    rate = width = channels = 0
    cursor = 0

    async def append_silence(milliseconds: int) -> None:
        nonlocal cursor
        pieces.append(silence(rate, width, channels, milliseconds))
        cursor += milliseconds

    for index, clause in enumerate(clauses):
        mp3 = work / f"clause-{index}.mp3"
        wav = work / f"clause-{index}.wav"
        await synthesize(clause["text"], mp3)
        to_wav(mp3, wav)
        file_rate, file_width, file_channels, frames = read_wav(wav)
        if index == 0:
            rate, width, channels = file_rate, file_width, file_channels
            await append_silence(HEAD_MS)
        spoken = duration_ms(len(frames), rate, width, channels)
        cues.append({"startMs": cursor, "endMs": cursor + spoken})
        pieces.append(frames)
        cursor += spoken
        gap = PARAGRAPH_GAP_MS if clause.get("paragraphBreakAfter") else CLAUSE_GAP_MS
        if index < len(clauses) - 1:
            await append_silence(gap)
    await append_silence(TAIL_MS)

    wav_out = work / "narration.wav"
    with wave.open(str(wav_out), "wb") as handle:
        handle.setnchannels(channels)
        handle.setsampwidth(width)
        handle.setframerate(rate)
        handle.writeframes(b"".join(pieces))
    mp3_out = Path(sys.argv[3])
    subprocess.check_call(
        ["ffmpeg", "-y", "-i", str(wav_out), "-c:a", "libmp3lame", "-b:a", "64k", str(mp3_out)],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    Path(sys.argv[4]).write_text(
        json.dumps({"durationMs": cursor, "cues": cues, "voice": VOICE, "rate": RATE}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(json.dumps({"durationMs": cursor, "cues": len(cues), "voice": VOICE, "rate": RATE}))


if __name__ == "__main__":
    asyncio.run(main())
