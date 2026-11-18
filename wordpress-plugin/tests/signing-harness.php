<?php
/**
 * P-2: drives the real Vigent_Woo_Core::send_event() against WordPress stubs
 * and prints what it would POST (body + signature headers) as JSON, so the
 * Node test can verify the signature with the server's own verifier. Also
 * checks secret encryption at rest round-trips. Not shipped in the zip.
 *
 * Run: php wordpress-plugin/tests/signing-harness.php
 */
define( 'ABSPATH', __DIR__ );
define( 'VIGENT_WOO_OPTION', 'vigent_woo_settings' );
define( 'VIGENT_WOO_VERSION', 'test' );
define( 'AUTH_KEY', 'harness-auth-key' );
define( 'SECURE_AUTH_SALT', 'harness-salt' );
define( 'MB_IN_BYTES', 1048576 );
define( 'HOUR_IN_SECONDS', 3600 );
define( 'MINUTE_IN_SECONDS', 60 );
define( 'DAY_IN_SECONDS', 86400 );

$GLOBALS['opts'] = array();
$GLOBALS['posted'] = array();

function get_option( $k, $d = false ) { return array_key_exists( $k, $GLOBALS['opts'] ) ? $GLOBALS['opts'][ $k ] : $d; }
function update_option( $k, $v, $a = null ) { $GLOBALS['opts'][ $k ] = $v; return true; }
function wp_json_encode( $v, $f = 0 ) { return json_encode( $v, $f ); }
function __( $s, $d = '' ) { return $s; }
function wp_salt( $s = 'auth' ) { return 'harness-wp-salt'; }
function wp_get_upload_dir() { return array( 'basedir' => '' ); }
function trailingslashit( $s ) { return rtrim( $s, '/' ) . '/'; }
function is_wp_error( $x ) { return $x instanceof WP_Error; }
class WP_Error { public function get_error_message() { return 'err'; } public function get_error_code() { return 'err'; } }
function wp_remote_post( $url, $args ) {
	$GLOBALS['posted'][] = array( 'url' => $url, 'headers' => $args['headers'], 'body' => $args['body'] );
	if ( false !== strpos( $url, '/api/integrations/woo-widget' ) ) {
		return array( 'code' => 200, 'body' => '{"agent_id":"cmagent\"><script>x</script>","script_url":"https://vigent.test/widget/lite.js","enabled":true}' );
	}
	return array( 'code' => 200, 'body' => '{"ok":true}' );
}
function wp_parse_url( $u ) { return parse_url( $u ); }
function untrailingslashit( $s ) { return rtrim( $s, '/' ); }
function home_url() { return 'https://shop.test/'; }
function esc_url( $s ) { return htmlspecialchars( $s, ENT_QUOTES ); }
function esc_attr( $s ) { return htmlspecialchars( $s, ENT_QUOTES ); }
function wp_remote_retrieve_response_code( $r ) { return $r['code']; }
function wp_remote_retrieve_body( $r ) { return $r['body']; }
function wp_remote_retrieve_header( $r, $h ) { return ''; }
function wp_count_posts( $t ) { return (object) array( 'publish' => 3 ); }
function sanitize_text_field( $s ) { return trim( (string) $s ); }
function esc_url_raw( $s ) { return $s; }
function current_time( $t ) { return gmdate( 'Y-m-d H:i:s' ); }
function delete_option( $k ) { unset( $GLOBALS['opts'][ $k ] ); return true; }
function set_transient( $k, $v, $e = 0 ) { return true; }
function get_transient( $k ) { return false; }
function delete_transient( $k ) { return true; }

require dirname( __DIR__ ) . '/vigent-woo/includes/class-vigent-woo-core.php';

$core = Vigent_Woo_Core::instance();
$secret = 'whsec_' . str_repeat( 'a1', 20 );
$core->update_settings( array( 'webhook_url' => 'https://vigent.test/api/sync/woocommerce', 'webhook_secret' => $secret ) );
$stored = $GLOBALS['opts'][ VIGENT_WOO_OPTION ]['webhook_secret'];
$settings = $core->get_settings();

$data = array( 'site_url' => 'https://shop.test', 'events' => array( array( 'topic' => 'product.updated', 'data' => array( 'id' => 7, 'name' => 'گلدان سفید', 'price' => '450000' ) ) ) );
$result = $core->send_event( 'batch', $data, false );

$widget = $core->set_widget_enabled( true );
$tag = $core->widget_tag();
$core->set_widget_enabled( false );
$tag_off = $core->widget_tag();

echo json_encode( array(
	'widget' => array( 'success' => $widget['success'], 'tag' => $tag, 'tagOff' => $tag_off ),
	'secret' => $secret,
	'storedEncrypted' => 0 === strpos( (string) $stored, 'enc:' ),
	'roundTrip' => $settings['webhook_secret'] === $secret,
	'success' => ! empty( $result['success'] ),
	'requests' => $GLOBALS['posted'],
), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES );
