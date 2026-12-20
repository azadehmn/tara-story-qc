export class BaleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BaleError";
  }
}

export interface BaleChat {
  id: number;
  type?: string;
  title?: string;
}

export interface BaleMessage {
  message_id: number;
  date: number;
  caption?: string;
  chat?: BaleChat;
  photo?: Array<{ file_id: string; width?: number; height?: number }>;
  document?: { file_id: string; mime_type?: string; file_name?: string };
  media_group_id?: string;
  caption_entities?: Array<{ url?: string; type?: string }>;
  entities?: Array<{ url?: string; type?: string }>;
}

export interface BaleUpdate {
  update_id: number;
  message?: BaleMessage;
  edited_message?: BaleMessage;
}

interface CallResult {
  ok?: boolean;
  result?: unknown;
  error_code?: number | string;
  description?: string;
  parameters?: { retry_after?: number };
}

export class BaleClient {
  constructor(
    private readonly token: string,
    private readonly origin: string,
  ) {}

  private endpoint(method: string): string {
    return `${this.origin}/bot${this.token}/${method}`;
  }

  async call(method: string, params: Record<string, unknown> = {}, timeoutMs = 40_000): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(this.endpoint(method), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
        signal: controller.signal,
      });
      let payload: CallResult;
      try {
        payload = (await response.json()) as CallResult;
      } catch {
        throw new BaleError(`${method} failed`);
      }
      if (!payload.ok) {
        throw new BaleError(`${method} was rejected`);
      }
      return payload.result;
    } catch (error) {
      if (error instanceof BaleError) {
        throw error;
      }
      throw new BaleError(`${method} failed`);
    } finally {
      clearTimeout(timer);
    }
  }

  async sendMessage(chatId: number | string, text: string, replyTo: number): Promise<{ message_id?: number }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25_000);
    try {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const response = await fetch(this.endpoint("sendMessage"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: chatId,
            reply_to_message_id: replyTo,
            text,
          }),
          signal: controller.signal,
        });
        let payload: CallResult;
        try {
          payload = (await response.json()) as CallResult;
        } catch {
          throw new BaleError("sendMessage failed");
        }
        if (payload.ok && payload.result && typeof payload.result === "object") {
          return payload.result as { message_id?: number };
        }
        if (String(payload.error_code) === "429" && attempt < 2) {
          const retry = Number(payload.parameters?.retry_after ?? 3);
          await new Promise((resolve) => setTimeout(resolve, Math.min(Math.max(retry, 2), 60) * 1000));
          continue;
        }
        throw new BaleError("sendMessage was rejected");
      }
      throw new BaleError("sendMessage was rejected");
    } catch (error) {
      if (error instanceof BaleError) {
        throw error;
      }
      throw new BaleError("sendMessage failed");
    } finally {
      clearTimeout(timer);
    }
  }

  async download(fileId: string): Promise<Uint8Array> {
    const file = (await this.call("getFile", { file_id: fileId })) as { file_path?: string };
    const filePath = file.file_path;
    if (!filePath || filePath.split("/").some((part) => part === "" || part === "." || part === "..")) {
      throw new BaleError("getFile returned an unusable file path");
    }
    const url = `${this.origin}/file/bot${this.token}/${filePath.split("/").map(encodeURIComponent).join("/")}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 40_000);
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) {
        throw new BaleError("Image download failed");
      }
      const buffer = new Uint8Array(await response.arrayBuffer());
      if (buffer.byteLength === 0 || buffer.byteLength > 20 * 1024 * 1024) {
        throw new BaleError("Image was empty or larger than the archive limit");
      }
      return buffer;
    } catch (error) {
      if (error instanceof BaleError) {
        throw error;
      }
      throw new BaleError("Image download failed");
    } finally {
      clearTimeout(timer);
    }
  }
}

export function bestPhotoId(message: BaleMessage): { fileId: string; count: number } | null {
  const photos = (message.photo ?? []).filter((photo) => photo.file_id);
  if (photos.length) {
    const best = photos.reduce((a, b) => ((a.width ?? 0) * (a.height ?? 0) >= (b.width ?? 0) * (b.height ?? 0) ? a : b));
    return { fileId: best.file_id, count: 1 };
  }
  const document = message.document;
  if (document?.file_id && (document.mime_type ?? "").startsWith("image/")) {
    return { fileId: document.file_id, count: 1 };
  }
  return null;
}

export function collectLinks(message: BaleMessage, caption: string): string[] {
  const fromText = caption.match(/https?:\/\/[^\s<>\u200e\u200f]+/gi) ?? [];
  const cleaned = fromText.map((url) => url.replace(/[.,،؛!?؟)\]»]+$/u, ""));
  const entities = [...(message.entities ?? []), ...(message.caption_entities ?? [])];
  for (const entity of entities) {
    if (entity.url) {
      cleaned.push(entity.url);
    }
  }
  return [...new Set(cleaned)];
}

export function extensionFor(bytes: Uint8Array): string {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    return "jpeg";
  }
  if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50) {
    return "png";
  }
  if (bytes.length >= 12 && bytes[8] === 0x57 && bytes[9] === 0x45) {
    return "webp";
  }
  if (bytes.length >= 4 && bytes[0] === 0x47 && bytes[1] === 0x49) {
    return "gif";
  }
  return "bin";
}

export function normalizeTitle(title: string): string {
  return title.replace(/\u064a/g, "\u06cc").replace(/\u0643/g, "\u06a9").replace(/\u200c/g, " ").replace(/\s+/g, " ").trim();
}
