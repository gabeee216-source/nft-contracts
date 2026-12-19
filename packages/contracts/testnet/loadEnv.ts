import { existsSync, readFileSync } from "fs";
import { resolve } from "path";

function parseEnvFile(contents: string): Record<string, string> {
    const parsed: Record<string, string> = {};

    for (const rawLine of contents.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith("#")) {
            continue;
        }

        const eq = line.indexOf("=");
        if (eq === -1) {
            continue;
        }

        const key = line.slice(0, eq).trim();
        let value = line.slice(eq + 1).trim();
        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
            value = value.slice(1, -1);
        }
        parsed[key] = value;
    }

    return parsed;
}

export function loadEnvFile(filePath = resolve(process.cwd(), ".env")) {
    if (!existsSync(filePath)) {
        return;
    }

    const parsed = parseEnvFile(readFileSync(filePath, "utf8"));
    for (const [key, value] of Object.entries(parsed)) {
        if (process.env[key] === undefined) {
            process.env[key] = value;
        }
    }
}

export function readEnv(name: string): string | undefined {
    const value = process.env[name];
    if (value === undefined) {
        return undefined;
    }
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
}

export function requireEnv(name: string): string {
    const value = readEnv(name);
    if (!value) {
        throw new Error(`Missing required environment variable ${name}. Copy .env.example to .env and fill it in.`);
    }
    return value;
}
