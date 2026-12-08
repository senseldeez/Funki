# PlatformIO-Zusatz: erzeugt nach dem Bauen zusätzlich firmware-merged.bin
# (ein einziges Abbild ab Adresse 0x0 – für Wokwi oder den Web-Flasher)
Import("env")

def merge(source, target, env):
    b = env.subst("$BUILD_DIR")
    cmd = ('"%s" --chip esp32c3 merge-bin -o "%s/firmware-merged.bin" '
           '--flash-mode dio --flash-size 4MB '
           '0x0 "%s/bootloader.bin" 0x8000 "%s/partitions.bin" 0x10000 "%s/firmware.bin"') % (
        env.subst("$PROJECT_PACKAGES_DIR/tool-esptool/esptool"), b, b, b, b)
    env.Execute(cmd)

env.AddPostAction("$BUILD_DIR/${PROGNAME}.bin", merge)
