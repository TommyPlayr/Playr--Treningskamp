import { Platform } from "react-native";
import { printToFileAsync } from "expo-print";
import { isAvailableAsync, shareAsync } from "expo-sharing";
import { cupPdfHtml, type CupPdf } from "./cup-pdf-html";

export async function shareCupPdf(doc: CupPdf) {
  const html = cupPdfHtml(doc);
  if (Platform.OS === "web") {
    const preview = window.open("", "_blank");
    if (!preview) throw new Error("Nettleseren blokkerte utskriftsvinduet.");
    preview.opener = null;
    preview.document.open();
    preview.document.write(html);
    preview.document.close();
    preview.focus();
    preview.print();
    return;
  }
  if (!await isAvailableAsync()) throw new Error("Deling er ikke tilgjengelig på denne enheten.");
  const { uri } = await printToFileAsync({ html, width: 595, height: 842 });
  await shareAsync(uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: doc.title });
}
