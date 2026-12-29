CREATE TABLE IF NOT EXISTS daily (
  day TEXT PRIMARY KEY,
  views INTEGER NOT NULL DEFAULT 0,
  normal INTEGER NOT NULL DEFAULT 0,
  rush INTEGER NOT NULL DEFAULT 0,
  super INTEGER NOT NULL DEFAULT 0,
  drills INTEGER NOT NULL DEFAULT 0,
  presets INTEGER NOT NULL DEFAULT 0,
  imports INTEGER NOT NULL DEFAULT 0,
  downloads INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  successes INTEGER NOT NULL DEFAULT 0,
  conflicts INTEGER NOT NULL DEFAULT 0,
  timeouts INTEGER NOT NULL DEFAULT 0,
  seconds INTEGER NOT NULL DEFAULT 0,
  errors INTEGER NOT NULL DEFAULT 0,
  firstVisits INTEGER NOT NULL DEFAULT 0,
  browserDays INTEGER NOT NULL DEFAULT 0,
  smallScreen INTEGER NOT NULL DEFAULT 0,
  mediumScreen INTEGER NOT NULL DEFAULT 0,
  largeScreen INTEGER NOT NULL DEFAULT 0,
  drops INTEGER NOT NULL DEFAULT 0,
  full INTEGER NOT NULL DEFAULT 0,
  creditCap INTEGER NOT NULL DEFAULT 0,
  contested INTEGER NOT NULL DEFAULT 0,
  rejected INTEGER NOT NULL DEFAULT 0,
  silent INTEGER NOT NULL DEFAULT 0,
  queries INTEGER NOT NULL DEFAULT 0,
  outside INTEGER NOT NULL DEFAULT 0,
  queryFailures INTEGER NOT NULL DEFAULT 0,
  refreshes INTEGER NOT NULL DEFAULT 0,
  exports INTEGER NOT NULL DEFAULT 0,
  expired INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS client_errors (
  day TEXT NOT NULL,
  build TEXT NOT NULL,
  kind TEXT NOT NULL,
  error_type TEXT NOT NULL,
  phase TEXT NOT NULL,
  screen TEXT NOT NULL,
  line INTEGER NOT NULL,
  hits INTEGER NOT NULL,
  PRIMARY KEY(day,build,kind,error_type,phase,screen,line)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS build_metrics (
  day TEXT NOT NULL,
  build TEXT NOT NULL,
  metric TEXT NOT NULL,
  hits INTEGER NOT NULL,
  PRIMARY KEY(day,build,metric)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS error_sites (
  day TEXT NOT NULL,
  build TEXT NOT NULL,
  kind TEXT NOT NULL,
  error_type TEXT NOT NULL,
  phase TEXT NOT NULL,
  screen TEXT NOT NULL,
  line INTEGER NOT NULL,
  col INTEGER NOT NULL,
  hits INTEGER NOT NULL,
  PRIMARY KEY(day,build,kind,error_type,phase,screen,line,col)
) WITHOUT ROWID;

CREATE VIEW IF NOT EXISTS all_client_errors AS
  SELECT day,build,kind,error_type,phase,screen,line,0 AS col,hits FROM client_errors
  UNION ALL SELECT day,build,kind,error_type,phase,screen,line,col,hits FROM error_sites;
