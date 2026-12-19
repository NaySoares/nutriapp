// Configuração do Metro para o monorepo: o aplicativo vive em apps/mobile,
// mas as dependências são instaladas pelo pnpm na raiz do repositório.
// Sem isto, o Metro não enxerga os pacotes fora de apps/mobile.
const { getDefaultConfig } = require("expo/metro-config");
const path = require("path");

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, "../..");

const config = getDefaultConfig(projectRoot);

config.watchFolders = [workspaceRoot];
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, "node_modules"),
  path.resolve(workspaceRoot, "node_modules"),
];

module.exports = config;
