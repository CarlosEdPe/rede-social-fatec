CREATE TABLE laravel_import_map (
 source TEXT NOT NULL,
 table_name TEXT NOT NULL,
 source_id INTEGER NOT NULL,
 target_id INTEGER NOT NULL,
 PRIMARY KEY(source,table_name,source_id)
);
