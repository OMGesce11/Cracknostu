import { XMLBuilder, XMLParser, XMLValidator } from "fast-xml-parser";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import { csvToJson, jsonToCsv } from "./tableConvert";

const xmlOptions = { ignoreAttributes: false, attributeNamePrefix: "@_", textNodeName: "#text", parseTagValue: false, parseAttributeValue: false };
/** XML maps attributes to @_name, text to #text, and repeated elements to arrays. */
export function convertData(text: string, from: string, to: string): string {
  if (from === "json" && to === "csv") return jsonToCsv(text);
  if (from === "csv" && to === "json") return csvToJson(text);
  let value: unknown;
  if (from === "json") value = JSON.parse(text);
  else if (from === "csv") value = JSON.parse(csvToJson(text));
  else if (from === "yaml" || from === "yml") value = parseYaml(text, { maxAliasCount: 100, uniqueKeys: true });
  else if (from === "xml") {
    if (/<!\s*(?:DOCTYPE|ENTITY)/i.test(text) || XMLValidator.validate(text) !== true) throw new Error("XML geçersiz veya belge türü içeriyor.");
    value = new XMLParser(xmlOptions).parse(text);
  } else throw new Error("Desteklenmeyen veri biçimi.");
  const json = JSON.stringify(value, null, 2);
  if (json === undefined) throw new Error("Veri boş veya desteklenmiyor.");
  if (to === "json") return json;
  if (to === "csv") return jsonToCsv(json);
  if (to === "yaml") return stringifyYaml(value);
  if (to === "xml") {
    if (!value || typeof value !== "object" || Array.isArray(value)) value = { root: value };
    const data = value as Record<string, unknown>;
    const root = Object.keys(data).filter((key) => !key.startsWith("?"));
    // XML must have one document element. Multiple JSON properties get a root wrapper.
    const output = new XMLBuilder({ ...xmlOptions, format: true, suppressEmptyNode: true }).build(root.length === 1 && !Array.isArray(data[root[0]]) ? data : { root: data });
    if (XMLValidator.validate(output) !== true) throw new Error("Veride geçersiz XML öğe veya öznitelik adı var.");
    return output;
  }
  throw new Error("Desteklenmeyen hedef biçimi.");
}
