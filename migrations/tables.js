export const up = function (knex) {
  return knex.schema
    .createTable("users", (table) => {
      table.increments("id").primary();
      table.string("username", 255).notNullable().unique();
      table.string("password", 255).notNullable();
      table.timestamps(true, true);
    })
    .createTable("links", (table) => {
      table.increments("id").primary();
      table.string("name", 255).notNullable();
      table.integer("clicks").notNullable().defaultTo(0);
      table.string("short", 8).notNullable().unique().index();
      table.boolean("is_archive").notNullable().defaultTo(false);
      table.timestamps(true, true);
    })
    .createTable("url_details", (table) => {
      table.increments("id").primary();
      table
        .integer("link_id")
        .unsigned()
        .references("id")
        .inTable("links")
        .onDelete("CASCADE");
      table.string("url", 2048).notNullable();
      table.float("perc").notNullable();
      table.integer("visits").notNullable().defaultTo(0);
    });
};

export const down = function (knex) {
  return knex.schema
    .dropTable("url_details")
    .dropTable("links")
    .dropTable("users");
};
