package pl.cytruscode.login;

import org.bukkit.ChatColor;
import org.bukkit.configuration.file.YamlConfiguration;

import java.io.File;

public final class Messages {

    private final CytrusLoginPlugin plugin;
    private YamlConfiguration config;

    public Messages(CytrusLoginPlugin plugin) {
        this.plugin = plugin;
        reload();
    }

    public void reload() {
        File file = new File(plugin.getDataFolder(), "messages.yml");
        this.config = YamlConfiguration.loadConfiguration(file);
    }

    public String get(String path, String... replacements) {
        String prefix = config.getString("prefix", "");
        return color(prefix + raw(path, replacements));
    }

    public String raw(String path, String... replacements) {
        String value = config.getString(path, path);
        if (replacements != null) {
            for (int i = 0; i + 1 < replacements.length; i += 2) {
                value = value.replace(replacements[i], replacements[i + 1]);
            }
        }
        return color(value);
    }

    private String color(String text) {
        return ChatColor.translateAlternateColorCodes('&', text == null ? "" : text);
    }
}
