import * as migration_20261125_211140_init from './20261125_211140_init';
import * as migration_20261125_231328_email_templates from './20261125_231328_email_templates';
import * as migration_20261130_174914_glossary from './20261130_174914_glossary';
import * as migration_20261201_073019_texts from './20261201_073019_texts';
import * as migration_20261201_104145_e2_e9_templates from './20261201_104145_e2_e9_templates';
import * as migration_20261201_114942_e10_template from './20261201_114942_e10_template';
import * as migration_20261201_180000_e11_template from './20261201_180000_e11_template';
import * as migration_20261206_170708_mcp_connector from './20261206_170708_mcp_connector';
import * as migration_20261208_044039_demo_caps from './20261208_044039_demo_caps';
import * as migration_20261214_090552_app_links from './20261214_090552_app_links';
import * as migration_20261215_170000_builder_links from './20261215_170000_builder_links';
import * as migration_20261215_170001_builder_links_rows from './20261215_170001_builder_links_rows';
import * as migration_20261214_164831_e4_signatory_template from './20261214_164831_e4_signatory_template';

export const migrations = [
  {
    up: migration_20261125_211140_init.up,
    down: migration_20261125_211140_init.down,
    name: '20261125_211140_init',
  },
  {
    up: migration_20261125_231328_email_templates.up,
    down: migration_20261125_231328_email_templates.down,
    name: '20261125_231328_email_templates',
  },
  {
    up: migration_20261130_174914_glossary.up,
    down: migration_20261130_174914_glossary.down,
    name: '20261130_174914_glossary',
  },
  {
    up: migration_20261201_073019_texts.up,
    down: migration_20261201_073019_texts.down,
    name: '20261201_073019_texts',
  },
  {
    up: migration_20261201_104145_e2_e9_templates.up,
    down: migration_20261201_104145_e2_e9_templates.down,
    name: '20261201_104145_e2_e9_templates',
  },
  {
    up: migration_20261201_114942_e10_template.up,
    down: migration_20261201_114942_e10_template.down,
    name: '20261201_114942_e10_template',
  },
  {
    up: migration_20261201_180000_e11_template.up,
    down: migration_20261201_180000_e11_template.down,
    name: '20261201_180000_e11_template',
  },
  {
    up: migration_20261206_170708_mcp_connector.up,
    down: migration_20261206_170708_mcp_connector.down,
    name: '20261206_170708_mcp_connector',
  },
  {
    up: migration_20261208_044039_demo_caps.up,
    down: migration_20261208_044039_demo_caps.down,
    name: '20261208_044039_demo_caps',
  },
  {
    up: migration_20261214_090552_app_links.up,
    down: migration_20261214_090552_app_links.down,
    name: '20261214_090552_app_links',
  },
  {
    up: migration_20261214_164831_e4_signatory_template.up,
    down: migration_20261214_164831_e4_signatory_template.down,
    name: '20261214_164831_e4_signatory_template',
  },
  {
    up: migration_20261215_170000_builder_links.up,
    down: migration_20261215_170000_builder_links.down,
    name: '20261215_170000_builder_links',
  },
  {
    up: migration_20261215_170001_builder_links_rows.up,
    down: migration_20261215_170001_builder_links_rows.down,
    name: '20261215_170001_builder_links_rows',
  },
];
