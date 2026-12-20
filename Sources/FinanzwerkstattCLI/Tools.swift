import Foundation

enum Catalog {
  static let uri = "ui://finanzwerkstatt/v1/ausgabe.html"
  static var resource: Fields {
    ["name": "Buchung prüfen", "mimeType": "text/html;profile=mcp-app", "uri": uri]
  }
  static func tools(write: Bool) -> [Fields] {
    func tool(
      _ name: String, _ description: String, _ fields: Fields = [:], _ required: [String] = [],
      _ meta: Fields = [:]
    ) -> Fields {
      [
        "name": name, "description": description,
        "inputSchema": [
          "type": "object", "properties": fields, "required": required,
          "additionalProperties": false,
        ] as Fields,
        "annotations": [
          "readOnlyHint": name != "confirm_expense", "destructiveHint": name == "confirm_expense",
          "idempotentHint": name != "prepare_expense", "openWorldHint": name == "prepare_expense",
        ],
        "_meta": meta,
      ]
    }
    let string = ["type": "string"]
    let pot = ["type": "string", "description": "ID aus list_pots oder eindeutiger Topfname"]
    let kind: Fields = ["type": "string", "enum": ["booked", "planned"]]
    var result = [
      tool("get_budget", "Budgetgruppen und Einnahmen nach Rhythmus in Rappen."),
      tool("list_pots", "Töpfe und gebuchte Salden in Rappen."),
      tool(
        "search_expenses",
        "Buchungen und Planung durchsuchen. Belege werden nur gezählt. Vor neuer Ausgabe auf Doppelungen prüfen.",
        [
          "query": string, "pot": pot, "kind": kind, "month": string, "offset": ["type": "integer"],
          "limit": ["type": "integer", "minimum": 1, "maximum": 50] as Fields,
        ]),
    ]
    if write {
      let file: Fields = [
        "type": "object",
        "properties": [
          "download_url": string, "file_id": string, "mime_type": string, "file_name": string,
        ],
        "required": ["download_url", "file_id"], "additionalProperties": false,
      ]
      result.append(
        tool(
          "prepare_expense",
          "Vorschlag ohne Speicherung. Für eine Buchung date, für Planung month. Für Korrektur zusätzlich id und kind aus search_expenses sowie alle neuen Werte im selben Topf. Originalfoto nur auf Wunsch. Nur die Karte bestätigt. Keine zweite Karte nachbilden.",
          [
            "pot": pot, "what": string, "id": string, "kind": kind, "file": file,
            "date": ["type": "string", "description": "JJJJ-MM-TT"],
            "month": ["type": "string", "description": "JJJJ-MM"],
            "amountMinor": [
              "type": "integer", "minimum": 1, "description": "Ganze Rappen CHF 12.34 = 1234",
            ] as Fields,
          ],
          ["pot", "what", "amountMinor"],
          ["ui": ["resourceUri": uri], "openai/outputTemplate": uri, "openai/fileParams": ["file"]])
      )
      result.append(
        tool(
          "confirm_expense", "Nur per Klick auf der Karte speichern.", ["token": string], ["token"],
          [
            "ui": ["visibility": ["app"]], "openai/visibility": "private",
            "openai/widgetAccessible": true,
          ]))
    }
    return result
  }
}
