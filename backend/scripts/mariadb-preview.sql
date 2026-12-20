-- v1. New synthetic databases only. The web account cannot change old events.
CREATE TABLE preview_streams (
  org CHAR(1) NOT NULL,
  module_id VARCHAR(16) NOT NULL,
  scope_id VARCHAR(16) NOT NULL,
  version INT UNSIGNED NOT NULL DEFAULT 0,
  digest CHAR(64),
  PRIMARY KEY (org,module_id,scope_id),
  CHECK ((version=0 AND digest IS NULL) OR (version>0 AND digest IS NOT NULL))
) ENGINE=InnoDB;

CREATE TABLE preview_events (
  org CHAR(1) NOT NULL,
  module_id VARCHAR(16) NOT NULL,
  scope_id VARCHAR(16) NOT NULL,
  seq INT UNSIGNED NOT NULL,
  digest CHAR(64) NOT NULL,
  command_id CHAR(36) NOT NULL,
  actor_id VARCHAR(80) NOT NULL,
  request_id CHAR(36) NOT NULL,
  event_utc DATETIME(3) NOT NULL,
  committed_utc DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  payload LONGTEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  PRIMARY KEY (org,module_id,scope_id,seq),
  UNIQUE KEY command_once (org,module_id,command_id),
  UNIQUE KEY request_once (org,module_id,request_id),
  FOREIGN KEY (org,module_id,scope_id) REFERENCES preview_streams(org,module_id,scope_id),
  CHECK (seq>0 AND JSON_VALID(payload) AND OCTET_LENGTH(payload)<=4194304)
) ENGINE=InnoDB;

INSERT INTO preview_streams(org,module_id,scope_id)
  SELECT locations.org,modules.module_id,locations.site
  FROM (SELECT 'A' org,'1' site UNION ALL SELECT 'A','2' UNION ALL SELECT 'A','3'
        UNION ALL SELECT 'B','4' UNION ALL SELECT 'A','5' UNION ALL SELECT 'A','6') locations
  CROSS JOIN (SELECT 'inspections' module_id UNION ALL SELECT 'visitors' UNION ALL SELECT 'equipment') modules;

INSERT INTO preview_streams(org,module_id,scope_id) VALUES
  ('A','vehicle','fleet'),('B','vehicle','fleet'),('A','trip','trips'),('B','trip','trips');
