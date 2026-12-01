-- 013: Banco de Talentos y candidatos de cada vacante (módulo 02, etapa 2).
-- El candidato se guarda una sola vez (talent_candidates) y se vincula a las vacantes
-- (hiring_candidates). Recepción de CVs (módulo 04) usará el mismo banco.

CREATE TABLE talent_candidates (
    id          INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_talent_candidates PRIMARY KEY,
    full_name   NVARCHAR(200)     NOT NULL,
    email       NVARCHAR(254)     NULL,
    phone       NVARCHAR(20)      NULL,
    education   NVARCHAR(500)     NULL,
    experience  NVARCHAR(1000)    NULL,
    -- 'portal' lo usará Recepción de CVs; a mano se elige entre los demás.
    source      NVARCHAR(20)      NOT NULL
                CONSTRAINT CK_talent_candidates_source
                CHECK (source IN ('portal', 'correo', 'recomendacion', 'bolsa_trabajo', 'otro')),
    notes       NVARCHAR(1000)    NULL,
    created_by  INT               NULL CONSTRAINT FK_talent_candidates_created_by REFERENCES employees (id),
    created_at  DATETIME2(0)      NOT NULL CONSTRAINT DF_talent_candidates_created DEFAULT SYSUTCDATETIME(),
    -- Al menos un medio de contacto.
    CONSTRAINT CK_talent_candidates_contact CHECK (email IS NOT NULL OR phone IS NOT NULL)
);

-- Un correo identifica a un solo candidato del banco.
CREATE UNIQUE INDEX UQ_talent_candidates_email ON talent_candidates (email) WHERE email IS NOT NULL;

CREATE TABLE hiring_candidates (
    id                 INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_hiring_candidates PRIMARY KEY,
    hiring_request_id  INT               NOT NULL CONSTRAINT FK_hiring_candidates_request REFERENCES hiring_requests (id),
    candidate_id       INT               NOT NULL CONSTRAINT FK_hiring_candidates_candidate REFERENCES talent_candidates (id),
    -- pending: sin revisar · shortlisted: pasa a evaluación · discarded: descartado.
    status             NVARCHAR(20)      NOT NULL CONSTRAINT DF_hiring_candidates_status DEFAULT 'pending'
                       CONSTRAINT CK_hiring_candidates_status CHECK (status IN ('pending', 'shortlisted', 'discarded')),
    added_by           INT               NOT NULL CONSTRAINT FK_hiring_candidates_added_by REFERENCES employees (id),
    added_at           DATETIME2(0)      NOT NULL CONSTRAINT DF_hiring_candidates_added DEFAULT SYSUTCDATETIME(),
    decided_by         INT               NULL CONSTRAINT FK_hiring_candidates_decided_by REFERENCES employees (id),
    decided_at         DATETIME2(0)      NULL,
    discard_reason     NVARCHAR(1000)    NULL,
    CONSTRAINT UQ_hiring_candidates UNIQUE (hiring_request_id, candidate_id),
    CONSTRAINT CK_hiring_candidates_discard_reason
        CHECK (status <> 'discarded' OR (discard_reason IS NOT NULL AND LEN(LTRIM(RTRIM(discard_reason))) > 0))
);

CREATE INDEX IX_hiring_candidates_candidate ON hiring_candidates (candidate_id);
