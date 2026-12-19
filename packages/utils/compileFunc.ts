//
// Cross-platform FunC compile helper. Uses the WASM compiler from
// @ton-community/func-js so tests and deploy tooling work on Linux, macOS, and Windows.
// Unlike ton-compiler's compileFunc this function does not include stdlib.fc.
//
import { compileFunc as compileFuncJs } from "@ton-community/func-js";
import { Cell } from "ton";

export async function compileFunc(source: string): Promise<{ fiftContent: string, cell: Cell  }> {
    const res = await compileFuncJs({
        targets: ["main.fc"],
        sources: {
            "main.fc": source,
        },
    });

    if (res.status === "error") {
        throw new Error(res.message);
    }

    const codeCell = Cell.fromBoc(Buffer.from(res.codeBoc, "base64"))[0];

    return { fiftContent: res.fiftCode, cell: codeCell };
}
