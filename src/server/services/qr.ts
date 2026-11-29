import QRCode from "qrcode";

/** SVG markup for a QR code (e.g. the UPI payment string). */
export async function qrSvg(payload: string): Promise<string> {
  return QRCode.toString(payload, {
    type: "svg",
    margin: 1,
    errorCorrectionLevel: "M",
    width: 240,
  });
}
