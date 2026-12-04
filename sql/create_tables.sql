CREATE TYPE user_type      AS ENUM ('staff', 'student', 'entrepreneur');
CREATE TYPE package_status AS ENUM ('stored', 'delivered');
CREATE TYPE email_notification_status AS ENUM ('pending', 'sent', 'failed');

CREATE TABLE users (
    id              INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    first_name      VARCHAR(80)  NOT NULL,
    last_name       VARCHAR(120),
    email           VARCHAR(150) NOT NULL,
    password_hash   VARCHAR(255) NOT NULL,
    type            user_type    NOT NULL,
    phone           VARCHAR(20),
    is_admin        BOOLEAN      NOT NULL DEFAULT FALSE,
    active          BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT chk_email CHECK (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')
);
CREATE UNIQUE INDEX ux_users_email ON users (lower(email));

CREATE TABLE locations (
    id              INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code            VARCHAR(20) NOT NULL UNIQUE
);

CREATE TABLE packages (
    id                  INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tracking_code       VARCHAR(60),
    sender              VARCHAR(150),
    owner_id            INT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    personal_receptor_id INT          REFERENCES users(id) ON DELETE RESTRICT,
    personal_delivered_by        INT REFERENCES users(id),
    location_id         INT          REFERENCES locations(id) ON DELETE SET NULL,
    status              package_status NOT NULL DEFAULT 'stored',
    received_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    delivered_at        TIMESTAMPTZ,

    CONSTRAINT chk_dates CHECK (delivered_at IS NULL OR delivered_at >= received_at),
    CONSTRAINT chk_delivered CHECK (
        status <> 'delivered' OR (delivered_at IS NOT NULL AND personal_delivered_by IS NOT NULL)
    )
);

CREATE TABLE email_notifications (
    id              INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    package_id      INT NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
    status          email_notification_status NOT NULL
);

-- CREATE INDEX ix_packages_owner    ON packages (owner_id);
-- CREATE INDEX ix_packages_status   ON packages (status);
-- CREATE INDEX ix_packages_location ON packages (location_id);
-- CREATE INDEX ix_packages_tracking ON packages (tracking_code);

