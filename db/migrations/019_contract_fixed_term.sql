-- 019: tercer tipo de contrato, «Por tiempo determinado» (decisión del usuario, 2026-12-08).
-- Tipos: indefinido, proyecto (se muestra como «Por obra»; mismo significado) y determinado.
-- El determinado lleva fecha de fin; el de obra puede no tenerla.

ALTER TABLE employees DROP CONSTRAINT CK_employees_contract_type;
ALTER TABLE employees ADD CONSTRAINT CK_employees_contract_type
    CHECK (contract_type IN ('indefinido', 'proyecto', 'determinado'));

ALTER TABLE hiring_requests DROP CONSTRAINT CK_hiring_requests_contract_type;
ALTER TABLE hiring_requests ADD CONSTRAINT CK_hiring_requests_contract_type
    CHECK (contract_type IN ('indefinido', 'proyecto', 'determinado'));
