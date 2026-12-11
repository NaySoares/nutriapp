#!/usr/bin/env python3
"""Resolve merge conflicts of feat/persona-espelho with origin/main.

Rule: #72 adapts to main. In docs/decisoes.md keep both sides.
For each conflict block, HEAD part = #72 side, MAIN part = origin/main side.
"""
import re
import sys

BASE = "/home/hatch/workspace/tmp-nutriapp-r2-persona/"

CONFLICT_RE = re.compile(
    r"^<<<<<<< HEAD\n(.*?)^=======\n(.*?)^>>>>>>> origin/main\n",
    re.MULTILINE | re.DOTALL,
)


def split_blocks(path):
    text = open(path, encoding="utf-8").read()
    blocks = []
    for m in CONFLICT_RE.finditer(text):
        blocks.append((m.group(1), m.group(2), m.start(), m.end()))
    return text, blocks


def replace_blocks(path, resolutions):
    text, blocks = split_blocks(path)
    assert len(blocks) == len(resolutions), (
        f"{path}: expected {len(resolutions)} blocks, found {len(blocks)}"
    )
    out = []
    pos = 0
    for (_, _, start, end), res in zip(blocks, resolutions):
        out.append(text[pos:start])
        out.append(res)
        pos = end
    out.append(text[pos:])
    result = "".join(out)
    assert "<<<<<<<" not in result and ">>>>>>>" not in result, f"{path}: markers left"
    open(path, "w", encoding="utf-8").write(result)
    print(f"resolved {path} ({len(blocks)} blocks)")


# --- 1. planController.ts: aplicar with refeicaoIds AND persona ---
p = BASE + "apps/api/src/controllers/planController.ts"
text, blocks = split_blocks(p)
assert len(blocks) == 1
head, main = blocks[0][0], blocks[0][1]
assert "personaAlvoId(request)" in head and "refeicaoIds" in main
replace_blocks(p, [
    "      const result = await service.aplicar(sessionId, id.data, input.data.pacienteId, input.data.refeicaoIds, personaAlvoId(request));\n",
])

# --- 2. planService.ts: aplicar(sessionId, id, pacienteId, refeicaoIds?, personaAlvoId?) ---
p = BASE + "apps/api/src/services/planService.ts"
text, blocks = split_blocks(p)
assert len(blocks) == 1
replace_blocks(p, [
    "    async aplicar(\n"
    "      sessionId: string,\n"
    "      id: string,\n"
    "      pacienteId: string,\n"
    "      refeicaoIds?: string[],\n"
    "      personaAlvoId?: string | null,\n"
    "    ): Promise<AplicarModeloResult> {\n"
    "      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);\n"
    "      if (!dono.success) return dono;\n"
    "      const ownerId = dono.ownerId;\n",
])

# --- 3. appointmentService.ts: findUpcomingByPatient (persona-aware) + create (persona prologue) ---
p = BASE + "apps/api/src/services/appointmentService.ts"
text, blocks = split_blocks(p)
assert len(blocks) == 1
head, main = blocks[0][0], blocks[0][1]
assert "async create" in head and "findUpcomingByPatient" in main
# main part: extract findUpcomingByPatient body, replacing its session-owner
# prologue with the persona resolution.
main_find = main.split("    async create(")[0]
assert "async findUpcomingByPatient" in main_find
main_find = main_find.replace(
    "    async findUpcomingByPatient(sessionId: string, patientId: string): Promise<FindUpcomingAppointmentResult> {\n"
    "      const ownerId = await sessions.findSessionOwner(sessionId);\n"
    "      if (!ownerId) return UNAUTHORIZED;\n",
    "    async findUpcomingByPatient(\n"
    "      sessionId: string,\n"
    "      patientId: string,\n"
    "      personaAlvoId?: string | null,\n"
    "    ): Promise<FindUpcomingAppointmentResult> {\n"
    "      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);\n"
    "      if (!dono.success) return dono;\n"
    "      const ownerId = dono.ownerId;\n",
)
main_find = main_find.replace(
    "      // O paciente precisa pertencer ao nutricionista da sessão: sem o\n",
    "      // O paciente precisa pertencer ao nutricionista dono dos dados\n"
    "      // (o alvo, em modo persona): sem o\n",
)
resolution = main_find + head
replace_blocks(p, [resolution])

# --- 4. notificationService.ts: HEAD prologue + MAIN dispensa body (2 blocks) ---
p = BASE + "apps/api/src/services/notificationService.ts"
text, blocks = split_blocks(p)
assert len(blocks) == 2
resolutions = []
for head, main, _, _ in blocks:
    head_lines = head.splitlines(keepends=True)
    main_lines = main.splitlines(keepends=True)
    # main starts with findSessionOwner (2 lines); the rest is the dispensa body.
    assert "findSessionOwner" in main_lines[0], main_lines[0]
    assert "UNAUTHORIZED" in main_lines[1], main_lines[1]
    resolutions.append("".join(head_lines) + "".join(main_lines[2:]))
replace_blocks(p, resolutions)

# --- 5. pacientes/page.tsx: union of imports ---
p = BASE + "apps/web/app/app/pacientes/page.tsx"
text, blocks = split_blocks(p)
assert len(blocks) == 1
replace_blocks(p, [
    "import { calculateAgeByDate, formatarDataNascimento, parseDataPaciente, toExtensiveDate } from '../../../utils/date';\n"
    "import { usePersonaStore } from '../../../stores/persona-store';\n"
    "import { confirmarAcaoEmPersona } from '../../../lib/persona';\n",
])

# --- 6. forms-appointment.tsx: (a) imports union, (b) confirmation + edit branch ---
p = BASE + "apps/web/components/agenda/forms-appointment.tsx"
text, blocks = split_blocks(p)
assert len(blocks) == 2
head1, main1, _, _ = blocks[0]
head2, main2, _, _ = blocks[1]
assert "confirmarAcaoEmPersona" in head1 and "STATUS_AGENDAMENTO_LABELS" in main1
assert "Esta criação altera" in head2 and "if (appointment)" in main2
res1 = (
    'import { confirmarAcaoEmPersona } from "../../lib/persona";\n'
    + main1  # shared import WITH STATUS_AGENDAMENTO_LABELS
)
confirmation = (
    "      // Confirmação dupla em persona (vale para criar e editar: o\n"
    "      // formulário é o mesmo nos dois casos).\n"
    "      if (\n"
    "        !(await confirmarAcaoEmPersona(\n"
    '          "Esta alteração muda os dados desse nutricionista",\n'
    "        ))\n"
    "      ) {\n"
    "        return;\n"
    "      }\n"
)
res2 = confirmation + main2
replace_blocks(p, [res1, res2])

# --- 7. forms-patient.tsx: (a) imports union, (b) confirmation + edit/create ---
p = BASE + "apps/web/components/pacientes/forms-patient.tsx"
text, blocks = split_blocks(p)
assert len(blocks) == 2
head1, main1, _, _ = blocks[0]
head2, main2, _, _ = blocks[1]
assert "confirmarAcaoEmPersona" in head1 and "PatientUpdateInput" in main1
assert "Este cadastro altera" in head2 and "if (isEditing && data)" in main2
res1 = (
    'import { confirmarAcaoEmPersona } from "../../lib/persona";\n'
    + main1  # shared import WITH PatientRecord/PatientUpdateInput
    + 'import { convertDateToString, isDateInFuture } from "../../utils/date";\n'
)
# HEAD part has the confirmation + a POST referencing `payload`, which does
# not exist in the merged file (HEAD defined it before the try; main defines
# it inside the create branch). Keep only the confirmation.
confirmation2 = (
    "      if (\n"
    "        !(await confirmarAcaoEmPersona(\n"
    '          "Esta alteração muda os dados desse nutricionista",\n'
    "        ))\n"
    "      ) {\n"
    "        return;\n"
    "      }\n"
)
res2 = confirmation2 + main2
replace_blocks(p, [res1, res2])

# --- 8. appointments/types.ts: UpdateAppointmentResult keeps both variants ---
p = BASE + "packages/shared/src/domain/appointments/types.ts"
text, blocks = split_blocks(p)
assert len(blocks) == 1
replace_blocks(p, [
    '  | { success: false; reason: "PERSONA_INVALIDA" }\n'
    '  | { success: false; reason: "SCHEDULE_CONFLICT" };\n',
])
# findUpcomingByPatient can now return PERSONA_INVALIDA: add the variant.
t = open(p, encoding="utf-8").read()
old = (
    "export type FindUpcomingAppointmentResult =\n"
    "  | { success: true; data: AppointmentRecord | null }\n"
    '  | { success: false; reason: "UNAUTHORIZED" }\n'
    '  | { success: false; reason: "NOT_FOUND" };\n'
)
new = (
    "export type FindUpcomingAppointmentResult =\n"
    "  | { success: true; data: AppointmentRecord | null }\n"
    '  | { success: false; reason: "UNAUTHORIZED" }\n'
    '  | { success: false; reason: "NOT_FOUND" }\n'
    '  | { success: false; reason: "PERSONA_INVALIDA" };\n'
)
assert old in t
open(p, "w", encoding="utf-8").write(t.replace(old, new))
print("added PERSONA_INVALIDA to FindUpcomingAppointmentResult")

# --- 9. patient/types.ts: Archive keeps PERSONA_INVALIDA + Restore kept ---
p = BASE + "packages/shared/src/domain/patient/types.ts"
text, blocks = split_blocks(p)
assert len(blocks) == 1
head, main = blocks[0][0], blocks[0][1]
assert "PERSONA_INVALIDA" in head and "RestorePatientResult" in main
main_restore = main.split("export type RestorePatientResult")[1]
replace_blocks(p, [
    '  | { success: false; reason: "NOT_FOUND" }\n'
    '  | { success: false; reason: "PERSONA_INVALIDA" };\n'
    "\n"
    "export type RestorePatientResult" + main_restore,
])

# --- 10. plan/types.ts: AplicarModeloResult keeps both variants ---
p = BASE + "packages/shared/src/domain/plan/types.ts"
text, blocks = split_blocks(p)
assert len(blocks) == 1
replace_blocks(p, [
    '  | { success: false; reason: "PERSONA_INVALIDA" }\n'
    '  | { success: false; reason: "INVALID_INPUT"; mensagem: string };\n',
])

# --- 11. docs/decisoes.md: keep both sides (main sections, then persona section) ---
p = BASE + "docs/decisoes.md"
text, blocks = split_blocks(p)
assert len(blocks) == 1
head, main = blocks[0][0], blocks[0][1]
assert head.startswith("## Modo persona") and main.startswith("## Agenda")
replace_blocks(p, [main + head])

print("ALL CONFLICTS RESOLVED")
