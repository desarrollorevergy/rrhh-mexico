-- 021: comunicados y avisos de RRHH para todos los colaboradores (inicio y /comunicados).
-- Decisión del usuario (2026-12-15): los publica solo RRHH y los ven todos.

CREATE TABLE announcements (
    id             INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_announcements PRIMARY KEY,
    title          NVARCHAR(150)     NOT NULL,
    -- aviso: algo que hay que saber o hacer · noticia: información general de la empresa.
    category       NVARCHAR(20)      NOT NULL
        CONSTRAINT CK_announcements_category CHECK (category IN ('aviso', 'noticia')),
    body           NVARCHAR(4000)    NOT NULL,
    -- Enlace opcional para saber más (documento de SharePoint, formulario…). Solo https://.
    link_url       NVARCHAR(1000)    NULL,
    -- Fijado: aparece primero en el inicio y en la lista.
    is_pinned      BIT               NOT NULL CONSTRAINT DF_announcements_pinned DEFAULT 0,
    -- Último día en que se muestra a los colaboradores; NULL = sin fecha de fin.
    visible_until  DATE              NULL,
    -- 0 = retirado por RRHH: deja de mostrarse, pero se conserva.
    is_active      BIT               NOT NULL CONSTRAINT DF_announcements_active DEFAULT 1,
    published_at   DATETIME2(0)      NOT NULL CONSTRAINT DF_announcements_published DEFAULT SYSUTCDATETIME(),
    -- SET NULL: las cargas de datos (demo, personal real) borran empleados; los comunicados se conservan.
    created_by     INT               NULL CONSTRAINT FK_announcements_created_by REFERENCES employees (id) ON DELETE SET NULL,
    updated_at     DATETIME2(0)      NOT NULL CONSTRAINT DF_announcements_updated DEFAULT SYSUTCDATETIME()
);

CREATE INDEX IX_announcements_list ON announcements (is_active, is_pinned, published_at);
