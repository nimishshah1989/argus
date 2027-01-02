# Check a CNC program: coverage (S98, ADR 0491)

No v1 page: the check is new. The sources compared are Nimish's TP-01 simulation (program O2001, three.js page he
sent on 1 Jan 2027) and his voice note asking for programs, simulation for setters and QC stops. v2:
`screens/v2/program-check/`, at `/analytics/machines/:id/program`, reached from "Check a CNC program" on the machine
page's nameplate card (milling machines only; lathes later).

## Coverage

| Item (TP-01 simulation or ask)            | Source     | v2      | Where in v2                                                                                |
| ----------------------------------------- | ---------- | ------- | ------------------------------------------------------------------------------------------ |
| Load a program                            | simulation | same    | Paste box and Open file (.nc, .txt, .tap, .mpf); stays in the browser, nothing saved       |
| Tool list with diameters                  | simulation | same    | Tools table from the program's tool changes; diameter from its heading only when named     |
| Machine limits                            | simulation | more    | X/Y travel and top spindle speed from the model's confirmed specs; missing = not known     |
| Raw block                                 | simulation | same    | Optional block X/Y/Z from and to; rapids into it are errors                                |
| Cycle time, time per tool                 | simulation | same    | Run time tile; Time per tool table (cutting, moving, tool change)                          |
| Tool path drawing                         | simulation | partial | Path seen from above, rapids dashed apart from cuts; the 3D view is a later step           |
| Stops for inspection (M00/M01 with notes) | simulation | same    | Stops list with the program's note for each                                                |
| QC record (CSV)                           | simulation | later   | Job card step: inspection values are recorded against the stops                            |
| Clamps                                    | simulation | later   | Said on the page as not checked yet                                                        |
| Errors before a setter runs it            | added      | more    | Errors, warnings and notices with the program line: rapid into material, travel, rpm, etc. |
| Tap feed read as pitch or per minute      | added      | same    | "Tap F means" choice (the M80 manual must say which; TP-01 line 226 depends on it)         |
| Program written from a drawing            | voice note | later   | Later step, after "any program first" (coordinator, 1 Jan 14:13Z)                          |
