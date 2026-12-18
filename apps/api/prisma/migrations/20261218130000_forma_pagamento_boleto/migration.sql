-- Boleto vira forma de pagamento da assinatura, ao lado de Pix e
-- cartão: a escolha é feita ao assinar e gravada como forma da
-- próxima cobrança. Só adiciona valor ao enum; nenhuma linha muda.
ALTER TYPE "FormaPagamentoAssinatura" ADD VALUE 'boleto';
