-- 014: evaluación técnica de los candidatos (módulo 02, etapa 3).
-- Un enlace de Microsoft Forms por vacante; RRHH anota a mano el resultado de cada candidato.
-- El resultado no se corrige una vez registrado (lo garantiza la aplicación).

ALTER TABLE hiring_requests ADD evaluation_form_url NVARCHAR(500) NULL;

ALTER TABLE hiring_candidates ADD
    evaluation_score    DECIMAL(5,2)    NULL CONSTRAINT CK_hiring_candidates_score CHECK (evaluation_score BETWEEN 0 AND 100),
    evaluation_comment  NVARCHAR(1000)  NULL,
    evaluated_by        INT             NULL CONSTRAINT FK_hiring_candidates_evaluated_by REFERENCES employees (id),
    evaluated_at        DATETIME2(0)    NULL;
