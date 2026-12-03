-- 018: catálogo de materiales de Onboarding (módulo 05, etapa 1).
-- Un material sin perfil de puesto es general (para todos); con perfil, solo para ese puesto.
-- Por ahora cada material es un enlace; los archivos llegarán con Azure Blob Storage.

CREATE TABLE onboarding_materials (
    id              INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_onboarding_materials PRIMARY KEY,
    title           NVARCHAR(150)     NOT NULL,
    description     NVARCHAR(1000)    NULL,
    url             NVARCHAR(1000)    NOT NULL,
    job_profile_id  INT               NULL CONSTRAINT FK_onboarding_materials_profile REFERENCES job_profiles (id),
    -- Orden dentro de su grupo (generales o los de un mismo perfil).
    sort_order      INT               NOT NULL CONSTRAINT DF_onboarding_materials_order DEFAULT 0,
    is_active       BIT               NOT NULL CONSTRAINT DF_onboarding_materials_active DEFAULT 1,
    created_by      INT               NULL CONSTRAINT FK_onboarding_materials_created_by REFERENCES employees (id),
    created_at      DATETIME2(0)      NOT NULL CONSTRAINT DF_onboarding_materials_created DEFAULT SYSUTCDATETIME(),
    updated_at      DATETIME2(0)      NOT NULL CONSTRAINT DF_onboarding_materials_updated DEFAULT SYSUTCDATETIME()
);

CREATE INDEX IX_onboarding_materials_group ON onboarding_materials (job_profile_id, is_active, sort_order);
