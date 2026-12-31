#include <signal.h>
#include <stddef.h>

// 1 if whoever started this process chose that a closed terminal does not end it, as `nohup` does.
int bvcli_hangup_is_ignored(void) {
  struct sigaction now;
  return sigaction(SIGHUP, NULL, &now) == 0 && now.sa_handler == SIG_IGN;
}
