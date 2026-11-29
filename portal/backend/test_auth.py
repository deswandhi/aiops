"""Run with python -m unittest test_auth in the backend environment."""
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
import auth
import store
from main import app


class AuthenticationTests(unittest.TestCase):
    def setUp(self):
        store.connect(':memory:')
        auth.sessions.clear()
        auth.attempts.clear()
        self.settings = patch('auth.get_settings')
        settings = self.settings.start().return_value
        settings.portal_username = 'operator'
        settings.portal_password = 'test-only-password'
        settings.portal_cookie_secure = True
        settings.portal_viewer_username = settings.portal_viewer_password = ''
        self.client = TestClient(app, base_url='https://testserver')

    def tearDown(self):
        self.settings.stop()

    def login(self):
        return self.client.post('/api/auth/login', json={
            'username': 'operator', 'password': 'test-only-password'})

    def test_protected_routes(self):
        for route in ['health', 'predictive/summary', 'detective/anomalies',
                      'diagnostic/causal-graph', 'chatbot/suggestions', 'apm/services',
                      'explorer/logs', 'infra/hosts', 'monitors', 'incidents', 'events', 'slos',
                      'synthetics', 'security/scan', 'security/audit', 'usage']:
            self.assertEqual(self.client.get('/api/' + route).status_code, 401)
        self.assertEqual(self.client.post('/api/chatbot/chat', json={}).status_code, 401)

    def test_login_logout_revokes_session(self):
        response = self.login()
        self.assertEqual(response.status_code, 200)
        cookie = response.headers['set-cookie']
        for flag in ['HttpOnly', 'Secure', 'SameSite=strict']:
            self.assertIn(flag, cookie)
        token = self.client.cookies.get(auth.COOKIE)
        self.assertEqual(self.client.get('/api/auth/session').json()['username'], 'operator')
        self.assertEqual(self.client.post('/api/auth/logout').status_code, 200)
        self.assertEqual(self.client.get('/api/auth/session').status_code, 401)
        self.assertNotIn(token, auth.sessions)

    def test_expired_and_forged_sessions(self):
        self.login()
        token = self.client.cookies.get(auth.COOKIE)
        auth.sessions[token] = ('operator', 0)
        self.assertEqual(self.client.get('/api/auth/session').status_code, 401)
        self.client.cookies.set(auth.COOKIE, 'forged')
        self.assertEqual(self.client.get('/api/predictive/summary').status_code, 401)

    def test_bad_password_and_rate_limit(self):
        for _ in range(10):
            response = self.client.post('/api/auth/login', json={'username': 'operator', 'password': 'wrong'})
            self.assertEqual(response.status_code, 401)
        self.assertEqual(self.login().status_code, 429)

    def test_cross_origin_rejected(self):
        self.assertEqual(self.client.post('/api/auth/login', headers={'Origin': 'https://evil.example'},
            json={'username': 'operator', 'password': 'test-only-password'}).status_code, 403)

    def test_missing_configuration(self):
        auth.get_settings().portal_password = ''
        self.assertEqual(self.login().status_code, 503)


if __name__ == '__main__':
    unittest.main()
