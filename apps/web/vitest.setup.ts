import { configure } from "@testing-library/react";

// O timeout padrão das esperas findBy*/waitFor é 1000 ms — o
// testTimeout do vitest.config não cobre isso — e em runner de CI
// carregado (suíte inteira em paralelo, api e web ao mesmo tempo)
// 1000 ms estoura de forma intermitente mesmo com o código correto:
// uma run quality verde e outra vermelha no mesmo commit. 5000 ms dá
// folga sem enfraquecer nenhuma asserção. Antes isso era configurado
// arquivo a arquivo (login, cadastro, planos-paciente, forms-plan) e
// os demais arquivos jsdom seguiam com o padrão de 1000 ms; aqui vale
// para a suíte web inteira de uma vez.
configure({ asyncUtilTimeout: 5000 });
