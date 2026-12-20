import { once } from "node:events";

// An OS-assigned port can be free for TCP but unusable by the browser and fetch.
// https://fetch.spec.whatwg.org/#port-blocking
const blocked = new Set([
  0, 1, 7, 9, 11, 13, 15, 17, 19, 20, 21, 22, 23, 25, 37, 42, 43, 53, 69, 77, 79, 87, 95,
  101, 102, 103, 104, 109, 110, 111, 113, 115, 117, 119, 123, 135, 137, 139, 143, 161, 179,
  389, 427, 465, 512, 513, 514, 515, 526, 530, 531, 532, 540, 548, 554, 556, 563, 587, 601,
  636, 989, 990, 993, 995, 1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566,
  6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080
]);

export async function listenLoopbackHttp(server, preferred = 0) {
  if (preferred && blocked.has(Number(preferred))) throw new Error("浏览器不允许使用此端口，请选择其他端口");
  // Some systems allocate sequentially, including the range 6665 through 6669.
  for (let attempt = 0; attempt < 8; attempt++) {
    server.listen(preferred, "127.0.0.1");
    await once(server, "listening");
    const port = server.address().port;
    if (!blocked.has(port)) return port;
    await new Promise(resolve => server.close(resolve));
  }
  throw new Error("暂时无法分配可用的本机端口，请重试");
}
