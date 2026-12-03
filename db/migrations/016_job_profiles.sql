-- 016: catálogo de Perfiles de Puesto (módulo 09) y enlace con Empleados y Contratación.

CREATE TABLE job_profiles (
    id                   INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_job_profiles PRIMARY KEY,
    -- 1. Identificación
    title                NVARCHAR(100)     NOT NULL,
    department_id        INT               NOT NULL CONSTRAINT FK_job_profiles_department REFERENCES departments (id),
    area                 NVARCHAR(100)     NULL,
    reports_to           NVARCHAR(100)     NULL,
    hierarchy_level      NVARCHAR(60)      NULL,
    -- 2. Objetivo del puesto
    objective            NVARCHAR(1000)    NOT NULL,
    -- 3. Funciones principales
    main_functions       NVARCHAR(3000)    NOT NULL,
    -- 4. Requisitos (escolaridad, experiencia y conocimientos coinciden con hiring_requests)
    education            NVARCHAR(500)     NOT NULL,
    experience           NVARCHAR(500)     NOT NULL,
    technical_knowledge  NVARCHAR(1000)    NOT NULL,
    languages            NVARCHAR(300)     NULL,
    -- 5. Competencias
    competencies         NVARCHAR(2000)    NULL,
    -- 6. Condiciones de trabajo
    work_schedule        NVARCHAR(300)     NULL,
    location             NVARCHAR(300)     NULL,
    travel_required      NVARCHAR(300)     NULL,
    occupational_risks   NVARCHAR(1000)    NULL,
    is_active            BIT               NOT NULL CONSTRAINT DF_job_profiles_active DEFAULT 1,
    created_by           INT               NULL CONSTRAINT FK_job_profiles_created_by REFERENCES employees (id),
    created_at           DATETIME2(0)      NOT NULL CONSTRAINT DF_job_profiles_created DEFAULT SYSUTCDATETIME(),
    updated_at           DATETIME2(0)      NOT NULL CONSTRAINT DF_job_profiles_updated DEFAULT SYSUTCDATETIME(),
    CONSTRAINT UQ_job_profiles_dept_title UNIQUE (department_id, title)
);

CREATE INDEX IX_job_profiles_department ON job_profiles (department_id, is_active);

EXEC('ALTER TABLE employees ADD job_profile_id INT NULL CONSTRAINT FK_employees_job_profile REFERENCES job_profiles (id)');
EXEC('ALTER TABLE hiring_requests ADD job_profile_id INT NULL CONSTRAINT FK_hiring_requests_job_profile REFERENCES job_profiles (id)');
