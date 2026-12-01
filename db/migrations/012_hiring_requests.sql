-- 012: solicitudes de contratación (módulo 02), etapa 1: la vacante y su aprobación.
-- El estado y el historial (RRHH -> Dirección) los guarda el motor de aprobaciones; aquí van
-- los datos de la vacante. Candidatos, evaluación y contratación llegarán en migraciones nuevas.

CREATE TABLE hiring_requests (
    id                   INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_hiring_requests PRIMARY KEY,
    -- Quien la pidió: el responsable o RRHH.
    requested_by         INT               NOT NULL CONSTRAINT FK_hiring_requests_requested_by REFERENCES employees (id),
    -- Texto libre por ahora; más adelante se enlazará a Perfiles de Puesto.
    job_title            NVARCHAR(100)     NOT NULL,
    department_id        INT               NOT NULL CONSTRAINT FK_hiring_requests_department REFERENCES departments (id),
    -- Analítica de la vacante: pasará a la ficha del contratado.
    project_id           INT               NOT NULL CONSTRAINT FK_hiring_requests_project REFERENCES projects (id),
    positions            INT               NOT NULL CONSTRAINT CK_hiring_requests_positions CHECK (positions BETWEEN 1 AND 50),
    reason               NVARCHAR(30)      NOT NULL
                         CONSTRAINT CK_hiring_requests_reason
                         CHECK (reason IN ('nuevo', 'sustitucion', 'incremento_actividad', 'cobertura_vacaciones')),
    contract_type        NVARCHAR(20)      NOT NULL
                         CONSTRAINT CK_hiring_requests_contract_type CHECK (contract_type IN ('indefinido', 'proyecto')),
    -- Fecha de ingreso deseada: al menos 14 días naturales después de la solicitud.
    start_date           DATE              NOT NULL,
    -- Requisitos del puesto, obligatorios.
    education            NVARCHAR(500)     NOT NULL,
    experience           NVARCHAR(500)     NOT NULL,
    technical_knowledge  NVARCHAR(1000)    NOT NULL,
    approval_request_id  INT               NULL CONSTRAINT FK_hiring_requests_approval REFERENCES approval_requests (id),
    created_at           DATETIME2(0)      NOT NULL CONSTRAINT DF_hiring_requests_created DEFAULT SYSUTCDATETIME()
);

CREATE INDEX IX_hiring_requests_requested_by ON hiring_requests (requested_by);
CREATE INDEX IX_hiring_requests_approval ON hiring_requests (approval_request_id);
