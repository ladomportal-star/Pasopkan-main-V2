import { Scanner, prepareZXingModule } from "@yudiel/react-qr-scanner";
// The decoder that browsers without a native BarcodeDetector (e.g. iPhone Safari) use.
// By default the library downloads it from a public CDN at runtime; serving the copy from
// our own build keeps check-in working under the site's Content-Security-Policy and pins
// it to the version in package-lock.json.
import zxingReaderWasm from "zxing-wasm/reader/zxing_reader.wasm?url";

prepareZXingModule({
  overrides: {
    locateFile: (path: string, prefix: string) =>
      path.endsWith(".wasm") ? zxingReaderWasm : prefix + path,
  },
});

export { Scanner };
