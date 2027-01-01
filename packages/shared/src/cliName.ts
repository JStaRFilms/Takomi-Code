export const CLI_COMMAND_NAME = "takomi-code";
/** Installs up to 0.1.16 run `t3`, so releases keep it as an alias of the command. */
export const LEGACY_CLI_COMMAND_NAME = "t3";
export const CLI_COMMAND_NAMES = [CLI_COMMAND_NAME, LEGACY_CLI_COMMAND_NAME] as const;
