import test from "node:test";
import assert from "node:assert/strict";
import { runDirectoryPicker } from "../server/directory-picker.mjs";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";

test("directory picker fails closed on unsupported platforms", async () => {
  await assert.rejects(
    runDirectoryPicker({ platform: "linux", env: {} }),
    /NATIVE_DIRECTORY_PICKER_UNSUPPORTED/,
  );
});

test("Linux desktop picker uses installed dialogs, handles cancellation and preserves Unicode", async () => {
  const commands = [];
  let code = 0;
  const spawnPicker = (command) => {
    commands.push(command);
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    queueMicrotask(() => {
      if (command === "zenity")
        return child.emit(
          "error",
          Object.assign(Error("Missing"), { code: "ENOENT" }),
        );
      child.stdout.end("/home/test/文档 A\n");
      child.emit("close", code);
    });
    return child;
  };
  const options = {
    platform: "linux",
    env: { WAYLAND_DISPLAY: "fixture" },
    spawnPicker,
  };
  assert.equal(await runDirectoryPicker(options), "/home/test/文档 A");
  assert.deepEqual(commands, ["zenity", "kdialog"]);
  code = 1;
  await assert.rejects(runDirectoryPicker(options), /CANCELLED/);
});
