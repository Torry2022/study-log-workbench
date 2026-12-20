import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import http from "node:http";
import { listenLoopbackHttp } from "./loopback-http.mjs";

test("automatic local services skip an entire blocked port range without leaking listeners", async () => {
  const server = new EventEmitter();
  let port = 6664;
  server.listen = (preferred, host) => {
    assert.equal(preferred, 0);
    assert.equal(host, "127.0.0.1");
    port++;
    queueMicrotask(() => server.emit("listening"));
  };
  server.address = () => ({ port });
  const closed = [];
  server.close = done => { closed.push(port); done(); };
  assert.equal(await listenLoopbackHttp(server), 6670);
  assert.deepEqual(closed, [6665, 6666, 6667, 6668, 6669]);
  assert.equal(server.listenerCount("error"), 0);
});

test("an unusable saved port is rejected and a fresh loopback port can serve the workspace", async t => {
  const server = http.createServer((_, response) => response.end("ready"));
  t.after(() => server.close());
  await assert.rejects(listenLoopbackHttp(server, 6667), /浏览器/);
  assert.equal(server.listening, false);
  const port = await listenLoopbackHttp(server);
  assert.equal(server.address().address, "127.0.0.1");
  const response = await fetch("http://127.0.0.1:" + port);
  assert.equal(await response.text(), "ready");
});
