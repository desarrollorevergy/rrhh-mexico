-- 015: contratación de candidatos y cierre de la vacante (módulo 02, etapa 4).
-- Al contratar se crea la ficha del empleado: el correo de empresa puede quedar pendiente hasta
-- que IT cree la cuenta, y el número provisional AUTO-<id> se sustituye cuando RRHH tenga el definitivo.

ALTER TABLE employees DROP CONSTRAINT UQ_employees_email;
ALTER TABLE employees ALTER COLUMN email NVARCHAR(254) NULL;
EXEC('CREATE UNIQUE INDEX UQ_employees_email ON employees (email) WHERE email IS NOT NULL');

-- Cuándo quedaron cubiertas todas las plazas de la vacante.
ALTER TABLE hiring_requests ADD filled_at DATETIME2(0) NULL;

-- selected: elegido para contratar por quien pidió la vacante · hired: contratado por RRHH, con su ficha creada.
ALTER TABLE hiring_candidates DROP CONSTRAINT CK_hiring_candidates_status;
ALTER TABLE hiring_candidates ADD
    CONSTRAINT CK_hiring_candidates_status
        CHECK (status IN ('pending', 'shortlisted', 'selected', 'hired', 'discarded')),
    selected_by        INT          NULL CONSTRAINT FK_hiring_candidates_selected_by REFERENCES employees (id),
    selected_at        DATETIME2(0) NULL,
    hired_employee_id  INT          NULL CONSTRAINT FK_hiring_candidates_employee REFERENCES employees (id),
    hired_by           INT          NULL CONSTRAINT FK_hiring_candidates_hired_by REFERENCES employees (id),
    hired_at           DATETIME2(0) NULL;

EXEC('ALTER TABLE hiring_candidates ADD CONSTRAINT CK_hiring_candidates_hired CHECK ((status = ''hired'' AND hired_employee_id IS NOT NULL) OR (status <> ''hired'' AND hired_employee_id IS NULL))');
EXEC('CREATE UNIQUE INDEX UQ_hiring_candidates_employee ON hiring_candidates (hired_employee_id) WHERE hired_employee_id IS NOT NULL');
