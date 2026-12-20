export * from "./domain/admin/index.js";
export * from "./domain/api/index.js";
export * from "./domain/audit/index.js";
export * from "./domain/auth/index.js";
export * from "./domain/finance/index.js";
export * from "./domain/reports/index.js";
export * from "./domain/measurement/index.js";
export * from "./domain/pagination/index.js";
export * from "./domain/settings/index.js";
export * from "./domain/subscription/index.js";
export * from "./domain/notification/index.js";
export * from "./domain/prontuario/index.js";
export * from "./domain/lembrete/index.js";
export * from "./domain/lgpd/index.js";
export * from "./domain/onboarding/index.js";
export * from "./domain/paciente-acesso/index.js";
export * from "./domain/diario/index.js";
export * from "./domain/metas/index.js";
export * from "./domain/consultas-paciente/index.js";
export * from "./domain/mensagens/index.js";
export * from "./domain/notificacoes-paciente/index.js";
export * from "./domain/saude/index.js";
export * from "./domain/paciente-plano/index.js";
export * from "./domain/resumo-app/index.js";

export type { User, Papel, PrefixoNome, Uf, CadastroNutricionista, CadastroUpdate } from "./domain/nutritionist/index.js";
export {
  PAPEL_NUTRICIONISTA,
  PAPEL_ADMINISTRADOR,
  PAPEIS,
  PREFIXO_DR,
  PREFIXO_DRA,
  PREFIXOS_NOME,
  PREFIXO_NOME_LABELS,
  nomeComPrefixo,
  prefixoNomeSchema,
  UFS,
  cpfValido,
  formatarCpf,
  formatarCep,
  formatarTelefone,
  somenteDigitosCadastro,
  cpfSchema,
  cepSchema,
  telefoneCadastroSchema,
  anoNascimentoSchema,
  ufSchema,
  cadastroNutricionistaSchema,
  cadastroResponseSchema,
  cadastroUpdateSchema,
} from "./domain/nutritionist/index.js";
export type {
  Atendimentos,
  CreateAppointmentResult,
  FindUpcomingAppointmentResult,
  ListAppointmentsResult,
  DeleteAppointmentResult,
  UpdateAppointmentResult,
  AppointmentRecord,
  AppointmentStatus,
} from "./domain/appointments/index.js";
export {
  AppointmentCreateInput,
  AppointmentUpdateInput,
  AppointmentCreate,
  AppointmentUpdate,
  appointmentIdSchema,
  appointmentUpdateSchema,
  LOCAIS,
  LOCAIS_LABELS,
  ATENDIMENTOS,
  ATENDIMENTOS_LABELS,
  TIPOS_CONSULTA,
  TIPOS_CONSULTA_LABELS,
  STATUS_AGENDAMENTO,
  STATUS_AGENDAMENTO_LABELS,
  DURATION_APPOINTMENT,
  DURATION_APPOINTMENT_LABELS,
  UPCOMING_STATUSES,
  PAST_STATUSES,
} from "./domain/appointments/index.js";

export type {
  Sex,
  PatientPage,
  PatientFilters,
  PatientCreateInput,
  PatientUpdateInput,
  PatientSelect,
  PatientRecord,
  PatientListRecord,
  PatientRepositoryPage,
  PatientListQuery,
  PatientStatus,
  ListPatientResult,
  CreatePatientResult,
  GetPatientResult,
  UpdatePatientResult,
  ArchivePatientResult,
  RestorePatientResult,
} from "./domain/patient/index.js";
export {
  patientIdSchema,
  patientUpdateSchema,
  patientCreateSchema,
  patientListQuerySchema,
  sexSchema,
  SEX_LABELS,
  PATIENT_STATUS,
  PATIENT_STATUS_LABELS,
} from "./domain/patient/index.js";

export type {
  FoodRecord,
  FoodPage,
  FoodCreateInput,
  FoodUpdateInput,
  FoodUsage,
  ListFoodResult,
  ListFoodGroupsResult,
  ListFoodByIdsResult,
  CreateFoodResult,
  UpdateFoodResult,
  DeleteFoodResult,
  ArchiveFoodResult,
  MergeFoodsResult,
  FoodImportError,
  FoodImportSummary,
  ImportFoodsResult,
  CsvImportRow,
} from "./domain/food/index.js";
export {
  foodIdSchema,
  foodUpdateSchema,
  foodCreateSchema,
  FOOD_CATEGORIES,
  parseFoodCsv,
  normalizeSearchName,
  ehNomeSimilar,
  palavraChave,
  buscarSimilares,
} from "./domain/food/index.js";

export type {
  AlergicoRecord,
  AlergicoPage,
  AlergicoCreateInput,
  AlergicoListQuery,
  ListAlergicosResult,
  CreateAlergicoResult,
} from "./domain/alergico/index.js";
export {
  alergicoIdSchema,
  alergicoCreateSchema,
  alergicoListQuerySchema,
} from "./domain/alergico/index.js";

export type {
  AjusteGramasParaMedida,
  MedidaCaseiraRecord,
  MedidaCaseiraCreateInput,
  MedidaCaseiraUpdateInput,
  MedidaCaseiraPromoverInput,
  UtensilioMedidaCaseira,
  UtensilioMedidaInput,
  ListMedidasCaseirasResult,
  CreateMedidaCaseiraResult,
  UpdateMedidaCaseiraResult,
  ArchiveMedidaCaseiraResult,
  PromoverMedidaCaseiraResult,
} from "./domain/medida-caseira/index.js";
export {
  UTENSILIOS_MEDIDA_CASEIRA,
  UTENSILIO_OUTRA,
  TAG_MEDIDA_PADRAO,
  TAG_MEDIDA_PESSOAL,
  TAG_MEDIDA_PESSOAL_ADMIN,
  montarDescricaoMedida,
  decomporDescricaoMedida,
  converterMedidaParaGramas,
  ajustarGramasParaMedida,
  escolherMedidaPadraoMaisProxima,
  medidaCaseiraCreateSchema,
  medidaCaseiraUpdateSchema,
  medidaCaseiraPromoverSchema,
  medidaCaseiraIdSchema,
} from "./domain/medida-caseira/index.js";

export type {
  MealCreate,
  MealUpdate,
  ItemMealCreate,
  ItemMealUpdate,
  MealIdSchema,
  TypeMeal,
  MealPage,
  ItemsMealRecord,
  MealListData,
  MealListPage,
  ItemsMealListData,
  MealUsage,
  ArchiveMealResult,
  DuplicateMealResult,
} from "./domain/meal/index.js";
export {
  TYPE_MEAL,
  TYPE_MEAL_LABELS,
  ItemMealCreateSchema,
  ItemMealUpdateSchema,
  MealCreateSchema,
  MealUpdateSchema,
  mealIdSchema,
  CreateMealResult,
  ListMealResult,
  UpdateMealResult,
  DeleteMealResult,
  MealRecord,
} from "./domain/meal/index.js";

export type {
  RefeicaoPlanoCreate,
  RefeicaoPlanoUpdate,
  ItemRefeicaoPlanoCreate,
  ItemRefeicaoPlanoUpdate,
  RefeicaoPlanoRecord,
  ItemRefeicaoPlanoRecord,
  SubstitutoPlano,
  RefeicaoEspecialPlano,
} from "./domain/plan-meal/index.js";
export {
  TIPO_REFEICAO,
  CATEGORIA_REFEICAO,
  RefeicaoPlanoCreateSchema,
  RefeicaoPlanoUpdateSchema,
  ItemRefeicaoPlanoCreateSchema,
  ItemRefeicaoPlanoUpdateSchema,
  substitutoPlanoSchema,
  refeicaoEspecialPlanoSchema,
} from "./domain/plan-meal/index.js";

export type {
  PlanoModeloCreateInput,
  PlanoModeloUpdateInput,
  AplicarModeloInput,
  PlanoModeloRecord,
  PlanoModeloPage,
  PlanoModeloTotais,
  ListPlanosModeloResult,
  GetPlanoModeloResult,
  CreatePlanoModeloResult,
  UpdatePlanoModeloResult,
  DeletePlanoModeloResult,
  DuplicatePlanoModeloResult,
  AplicarModeloResult,
} from "./domain/plan/index.js";
export {
  planoModeloCreateSchema,
  planoModeloUpdateSchema,
  planoModeloIdSchema,
  aplicarModeloSchema,
  planoModeloFiltersSchema,
  OBJETIVOS_PLANO_MODELO,
  CATEGORIAS_PLANO_MODELO,
} from "./domain/plan/index.js";

export type {
  PlanoPacienteCreateInput,
  PlanoPacienteUpdateInput,
  PlanoPacienteMealsInput,
  PlanoPacienteRecord,
  PlanoPacientePage,
  PlanoPacienteResumo,
  ListPlanosPacienteResult,
  GetPlanoPacienteResult,
  CreatePlanoPacienteResult,
  UpdatePlanoPacienteResult,
  DeletePlanoPacienteResult,
  DuplicatePlanoPacienteResult,
  ReplacePlanoPacienteMealsResult,
  GetPlanoPacienteResumoResult,
} from "./domain/patient-plan/index.js";
export {
  distribuicaoMacrosSchema,
  planoPacienteCreateSchema,
  planoPacienteUpdateSchema,
  planoPacienteMealsSchema,
  planoPacienteIdSchema,
  planoPacienteFiltersSchema,
} from "./domain/patient-plan/index.js";

export type {
  NutritionistCreate,
  NutritionistUpdate,
} from "./domain/nutritionist/index.js";
export {
  nutritionistCreateSchema,
  nutritionistUpdateSchema,
} from "./domain/nutritionist/index.js";

export {
  ajustarDistribuicaoMacros,
  DEFAULT_ACTIVITY_FACTORS,
  calculateAge,
  calculateGet,
  calculateImc,
  calculateMacronutrients,
  calculateNutritionalMetrics,
  calculatePercentualGordura,
  calculateRcq,
  calculateTmb,
  calcularProgressoMeta,
  compararSubstituto,
  classificarImc,
  CLASSIFICACAO_IMC_LABELS,
  DISTRIBUICAO_MACROS_PADRAO,
  FORMULA_GORDURA_LABELS,
  listarDadosAusentes,
  metasMacros,
  nutrientesParaGramas,
  somarNutrientes,
  TOLERANCIA_COMPATIBILIDADE_SUBSTITUTO_PCT,
} from "./nutri-calc/index.js";
export type {
  CampoComparacaoSubstituto,
  CampoDistribuicaoMacros,
  ComparacaoMacroSubstituto,
  ComparacaoSubstituto,
  Circunferencias,
  ClassificacaoImc,
  DadoAusente,
  DistribuicaoMacros,
  DobrasCutaneas,
  FormulaGordura,
  GetInput,
  NutriCalcInput,
  NutritionalMetrics,
  TmbFormula,
  NutrientesPorcao,
} from "./nutri-calc/index.js";
